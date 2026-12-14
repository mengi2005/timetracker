# 시간트래커

계획과 실제 활동을 5분 단위로 기록하는 개인용 웹앱입니다. 기기의 현지 시각으로 04:00에 새 하루가 시작됩니다. 예를 들어 12월 14일 02:00의 기록은 12월 13일 화면에 표시됩니다.

- **기록하기**에서 오늘의 계획을 눌러 기록을 시작하거나, 활동 이름과 색을 직접 입력합니다. 그리드의 기록을 누르면 시간과 코멘트를 편집할 수 있습니다.
- **돌아보기**에서 같은 시간축 위의 계획과 실제 기록을 나란히 비교합니다.
- **계획하기**에서 빈 칸을 드래그해 일정을 만들고, 기존 일정을 눌러 편집합니다. 터치 화면에서는 왼쪽 시간 라벨 영역을 위아래로 밀어 스크롤할 수 있습니다.
- 오른쪽 상단의 **달력**에서 다른 날짜로 이동합니다. 선택한 날짜는 세 탭에 공통으로 적용됩니다.

## 로컬 실행과 테스트

프로젝트 폴더에서 정적 서버를 실행한 뒤 `http://localhost:8000/`을 엽니다. 시안 예제 데이터는 `http://localhost:8000/?demo=1`에서 확인합니다.

```powershell
python -m http.server 8000
```

Node.js가 설치된 환경에서 프로젝트 폴더의 테스트를 실행합니다.

```powershell
node test.mjs
```

## GitHub Pages 배포

1. GitHub 저장소를 만들고 `index.html`, `style.css`, 앱의 JavaScript 모듈, `manifest.webmanifest`, `service-worker.js`, `icons/`를 저장소 루트에 올립니다. 상대 경로를 유지합니다.
2. 저장소의 **Settings → Pages**로 이동합니다. **Build and deployment → Source**에서 **Deploy from a branch**를 선택합니다.
3. 앱을 올린 브랜치(예: `main`)와 **/(root)**를 선택하고 **Save**를 누릅니다.
4. 배포가 끝나면 Pages 설정에 표시된 HTTPS 주소를 엽니다. 프로젝트 사이트 주소는 일반적으로 `https://<계정>.github.io/<저장소>/`입니다.

[GitHub Pages 게시 소스 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 아이폰에 설치

1. Safari에서 배포 주소를 엽니다.
2. **공유 → 홈 화면에 추가**를 누릅니다. Safari 탭 배치에 따라 페이지 메뉴를 먼저 열어야 할 수 있습니다.
3. **웹 앱으로 열기** 옵션이 표시되면 켠 다음 **추가**를 누릅니다.
4. 홈 화면 아이콘으로 앱을 열고 온라인 상태에서 첫 로드를 마칩니다. 앱 파일이 캐시된 뒤에는 오프라인에서도 기록과 계획을 열고 편집할 수 있습니다.

[Apple의 Safari 웹 앱 설치 안내](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)

## GitHub Gist 동기화

동기화는 선택 사항입니다. 기본적으로 계획과 기록은 현재 브라우저의 로컬 저장소에 저장됩니다.

1. GitHub에서 **Settings → Developer settings → Personal access tokens → Tokens (classic)**으로 이동합니다.
2. **Generate new token (classic)**을 선택하고 이름과 만료일을 정합니다. 권한 목록에서는 **`gist`만** 선택한 뒤 발급된 토큰을 복사합니다. [토큰 발급 절차](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-personal-access-token-classic) · [`gist` 권한](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps#available-scopes)
3. 앱의 **달력 → 동기화**를 열고 토큰을 입력한 뒤 **지금 동기화**를 누릅니다. **Gist ID**를 비워 두면 앱이 `timetracker-data`라는 secret Gist를 찾아 연결하고, 없으면 새로 만듭니다. 연결할 Gist가 정해져 있으면 주소 끝의 ID를 입력합니다.
4. 다른 기기에서도 같은 GitHub 계정에서 발급한 토큰과 동일한 Gist ID를 입력한 뒤 Gist 데이터를 가져옵니다.

### 사용 시 알아둘 점

- Secret Gist는 GitHub의 탐색 목록에 표시되지 않지만 주소를 아는 누구나 내용을 읽을 수 있습니다. 앱은 동기화 데이터를 암호화하지 않으므로, 보호가 필요한 일정과 기록은 로컬에만 보관하세요. [Secret Gist 공개 범위](https://docs.github.com/en/get-started/writing-on-github/editing-and-sharing-content-with-gists/creating-gists)
- 토큰 입력란은 화면에서 값을 가립니다. 저장한 토큰은 현재 브라우저의 `localStorage`에 남습니다. 토큰은 저장소나 URL에 붙여넣지 마세요.
- 두 기기에서 동시에 업로드하면 먼저 올린 변경 일부가 나중 요청에 덮일 수 있습니다. 한 기기의 동기화가 끝난 뒤 다음 기기에서 동기화하세요.
- 날짜 경계와 타이머는 각 기기의 시계와 시간대를 사용합니다. 시계나 시간대가 다르면 같은 활동이 그리드에서 다른 위치에 보일 수 있습니다.
- 일광절약시간 전환일에도 그리드는 24행을 유지하므로, 해당 날짜의 시간 라벨과 실제 현지 시각이 어긋날 수 있습니다.
- 오프라인 실행은 온라인에서 첫 로드를 마친 뒤부터 가능합니다. Gist 동기화에는 인터넷 연결이 필요하며, 브라우저의 사이트 데이터를 지우면 로컬 기록과 동기화 설정도 지워집니다.
