import { mergeData, validData } from './model.mjs';

const api = 'https://api.github.com';
const storageKey = 'timetracker.v1.sync';
const filename = 'timetracker-data.json';
const description = 'timetracker-data';
const gistIdPattern = /^[a-f0-9]{1,64}$/i;

class SyncError extends Error {}

function ensure(condition, message) {
  if (!condition) throw new SyncError(message);
}

function isSyncGist(gist) {
  return gist?.public === false && gist.description === description;
}

function isGistId(value) {
  return typeof value === 'string' && gistIdPattern.test(value);
}

function validRemote(data) {
  return validData(data) && Object.keys(data).length === 3 &&
    [data.plans, data.records].every(items => {
      return new Set(items.map(item => item.id)).size === items.length;
    });
}

function writeBody(data) {
  return { files: { [filename]: { content: JSON.stringify(data) } } };
}

function serialize(data) {
  return JSON.stringify(data, (_key, value) => {
    if (Array.isArray(value)) {
      return [...value].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
    }
    return value;
  });
}

export function createSync({ getData, applyData, onStatus, demo = false, storage, request = globalThis.fetch }) {
  const empty = () => ({ token: '', gistId: '', lastSync: null });
  let config = empty();
  let error = null;
  if (!demo) {
    try {
      storage ??= globalThis.localStorage;
      const saved = JSON.parse(storage?.getItem(storageKey) ?? 'null');
      if (typeof saved?.token === 'string' && saved.token) {
        config = {
          token: saved.token,
          gistId: isGistId(saved.gistId) && saved.gistId !== saved.token ? saved.gistId.toLowerCase() : '',
          lastSync: typeof saved.lastSync === 'string' ? saved.lastSync : null,
        };
      }
    } catch {
      error = '이 브라우저에서 동기화 설정을 읽을 수 없습니다.';
    }
  }

  let controller = new AbortController();
  let queue = Promise.resolve();
  let timer;
  let busy = false;

  function settings() {
    return { gistId: config.gistId, lastSync: config.lastSync, connected: !!config.token, busy, error };
  }

  function notify() {
    onStatus?.(settings());
  }

  function persist(clear = false) {
    try {
      if (clear) storage?.removeItem(storageKey);
      else storage?.setItem(storageKey, JSON.stringify(config));
    } catch {
      error = '이 브라우저에서 동기화 설정을 저장할 수 없습니다.';
    }
  }

  function cancel() {
    clearTimeout(timer);
    controller.abort();
    controller = new AbortController();
    busy = false;
    error = null;
  }

  async function call(path, signal, method = 'GET', body) {
    signal.throwIfAborted();
    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + config.token,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (body) headers['Content-Type'] = 'application/json';
    const response = await request(api + path, {
      method, headers, signal, cache: 'no-store', credentials: 'omit',
      redirect: 'error', body: body && JSON.stringify(body),
    });
    signal.throwIfAborted();
    ensure(response.status !== 401, 'GitHub 토큰을 확인해 주세요.');
    ensure(response.status !== 403 && response.status !== 429, 'GitHub 토큰 권한 또는 API 사용량을 확인해 주세요.');
    ensure(response.status !== 404, 'Gist ID와 GitHub 토큰 권한을 확인해 주세요.');
    ensure(response.ok, 'GitHub 동기화 요청을 완료하지 못했습니다.');
    return response;
  }

  async function findGist(signal) {
    let page = 1;
    while (true) {
      const response = await call('/gists?per_page=100&page=' + page, signal);
      const list = await response.json();
      ensure(Array.isArray(list), 'GitHub Gist 목록을 읽을 수 없습니다.');
      const match = list.find(isSyncGist);
      if (match) {
        ensure(isGistId(match.id), 'GitHub Gist ID를 확인할 수 없습니다.');
        return match.id.toLowerCase();
      }
      if (!/rel="next"/.test(response.headers.get('Link') ?? '')) return '';
      page += 1;
    }
  }

  async function readData(gistId, signal) {
    const response = await call('/gists/' + gistId, signal);
    const gist = await response.json();
    ensure(gist?.id === gistId && isSyncGist(gist), '시간 트래커의 비공개 Gist를 확인해 주세요.');
    const file = gist.files[filename];
    ensure(file, 'Gist에서 시간 트래커 데이터 파일을 찾을 수 없습니다.');
    let content = file?.content;
    if (file?.truncated) {
      const raw = new URL(file.raw_url);
      const parts = raw.pathname.split('/');
      ensure(raw.origin === 'https://gist.githubusercontent.com' && !raw.username && !raw.password &&
        parts.length === 6 && parts[2] === gistId && parts[3] === 'raw' &&
        /^[a-f0-9]{40}$/i.test(parts[4]) && parts[5] === filename,
      'Gist의 원본 파일 주소를 확인할 수 없습니다.');
      const rawResponse = await request(raw.href, {
        signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      });
      ensure(rawResponse.ok, 'Gist의 원본 파일을 읽을 수 없습니다.');
      content = await rawResponse.text();
    }
    let data;
    try {
      data = JSON.parse(content);
    } catch {
      throw new SyncError('Gist에 읽을 수 없는 시간 기록이 있습니다.');
    }
    ensure(validRemote(data), 'Gist 데이터 형식이 현재 시간 트래커와 호환되지 않습니다.');
    return data;
  }

  function changed() {
    if (demo || !config.token) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void now(); }, 2000);
  }

  async function reconcile(push, signal) {
    let gistId = config.gistId;
    if (!gistId) gistId = await findGist(signal);
    signal.throwIfAborted();
    if (!gistId) {
      const local = getData();
      ensure(validData(local), '이 기기의 데이터 형식을 확인해 주세요.');
      const snapshot = serialize(local);
      const response = await call('/gists', signal, 'POST', {
        ...writeBody(local), description, public: false,
      });
      const gist = await response.json();
      signal.throwIfAborted();
      ensure(isGistId(gist?.id) && isSyncGist(gist), '만든 시간 트래커 Gist를 확인할 수 없습니다.');
      config.gistId = gist.id;
      if (serialize(getData()) !== snapshot) changed();
      return true;
    }

    const remote = await readData(gistId, signal);
    signal.throwIfAborted();
    config.gistId = gistId;
    const local = getData();
    ensure(validData(local), '이 기기의 데이터 형식을 확인해 주세요.');
    const merged = mergeData(local, remote);
    const snapshot = serialize(merged);
    if (snapshot !== serialize(local)) applyData(merged);
    if (snapshot === serialize(remote)) return true;
    if (!push) {
      changed();
      return false;
    }
    await call('/gists/' + gistId, signal, 'PATCH', writeBody(merged));
    if (serialize(getData()) !== snapshot) changed();
    return true;
  }

  function enqueue(push) {
    if (demo || !config.token) return Promise.resolve(false);
    const connection = controller.signal;
    const operation = queue.then(async () => {
      if (connection.aborted) return false;
      const operationController = new AbortController();
      const abort = () => operationController.abort();
      connection.addEventListener('abort', abort, { once: true });
      const timeout = setTimeout(abort, 30_000);
      const { signal } = operationController;
      busy = true;
      error = null;
      try {
        notify();
        const complete = await reconcile(push, signal);
        connection.throwIfAborted();
        if (complete) config.lastSync = new Date().toISOString();
        persist();
        return true;
      } catch (failure) {
        if (!connection.aborted) {
          error = failure instanceof SyncError ? failure.message : '동기화 연결에 실패했습니다. 잠시 후 다시 시도해 주세요.';
        }
        return false;
      } finally {
        clearTimeout(timeout);
        connection.removeEventListener('abort', abort);
        if (!connection.aborted) {
          busy = false;
          notify();
        }
      }
    });
    queue = operation.catch(() => {});
    return operation;
  }

  function now() {
    clearTimeout(timer);
    return enqueue(true);
  }

  function pull() {
    return enqueue(false);
  }

  function configure(token = '', gistId = '') {
    if (demo) return Promise.resolve(false);
    token = token.trim() || config.token;
    gistId = gistId.trim().toLowerCase();
    if (!gistId && token === config.token) gistId = config.gistId;
    if (!token || (gistId && (!isGistId(gistId) || token.toLowerCase() === gistId))) {
      error = !token ? 'GitHub 토큰을 입력해 주세요.' : '올바른 Gist ID를 입력해 주세요.';
      notify();
      return Promise.resolve(false);
    }
    const lastSync = token === config.token && gistId === config.gistId ? config.lastSync : null;
    cancel();
    config = { token, gistId, lastSync };
    persist();
    notify();
    return now();
  }

  function disconnect() {
    if (demo) return;
    cancel();
    config = empty();
    persist(true);
    notify();
  }

  return { settings, configure, disconnect, pull, now, changed };
}
