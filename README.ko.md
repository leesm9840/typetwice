# typetwice

[English](README.md)

영어로 한 번, 입력기로 한 번 쳐 봅니다. 한국어·일본어·중국어 입력을 망가뜨리는 Enter 처리기를 찾고, 브라우저에서 확인하고, 고치는 도구입니다.

맥에서 한글을 칠 때 마지막 글자는 조합 중인 상태입니다. 아래 코드는 그 글자를 확정하는 Enter를 "전송"으로 받아들입니다.

```jsx
<input onKeyDown={(e) => { if (e.key === 'Enter') send(); }} />
```

그래서 한국어 사용자는 마지막 글자가 한 번 더 전송되고, 일본어·중국어 사용자는 쓰다 만 문장이 전송됩니다. 윈도우와 리눅스의 Chrome에서는 멀쩡해서 테스트에 잘 걸리지 않습니다.

![맥 Chrome에서 Enter 한 번이 만드는 이벤트. onKeyDown만 쓰면 한국어는 두 번 전송되고 일본어는 다 쓰기 전에 전송된다. onKeyPress, form, 확인 코드를 더한 onKeyDown은 정상이다.](docs/one-enter.ko.png)

## 쓰는 법

```bash
git clone https://github.com/leesm9840/typetwice
cd typetwice
npm install

node bin/typetwice.js scan ../my-app/src      # 위험한 처리기 찾기
node bin/typetwice.js fix  ../my-app/src      # 바뀔 내용 미리 보기
node bin/typetwice.js fix  ../my-app/src --write   # 저장
```

실제 브라우저에서 확인하려면 드라이버를 설치하고 실행 중인 주소를 넣습니다. 맥의 이벤트 순서를 재생하므로 맥이 없어도 됩니다.

```bash
npm install playwright-core
npx playwright-core install chromium
node bin/typetwice.js check http://localhost:5173 --click "채팅 열기"
```

`scan`과 `check`는 문제를 찾으면 종료 코드 1을 돌려주므로 배포 전 검사에 넣을 수 있습니다. `check`는 검사할 입력창이 없으면 2를 돌려줍니다.

| 명령 | 하는 일 |
| --- | --- |
| `scan <경로...> [--json]` | React 소스에서 입력창의 Enter 처리기를 찾아 위험, 확인 있음, keypress로 나눕니다 |
| `fix <경로...> [--write]` | 빠진 확인 코드를 넣습니다. 안전하게 바꿀 수 없는 것은 목록으로 알려 줍니다 |
| `check <주소> [--selector css] [--click 글자] [--with-shim] [--channel chrome]` | 보이는 입력창마다 영어와 입력기로 쳐 보고 결과를 비교합니다 |
| `shim` | 페이지 전체를 보호하는 1kB 조각 코드를 출력합니다 |

## 직접 고치려면

```js
if (e.nativeEvent.isComposing || e.keyCode === 229) return;   // React
if (e.isComposing || e.keyCode === 229) return;               // 일반 DOM
```

둘 다 확인해야 합니다. 일부 사파리 버전에서는 키가 도착할 때 조합이 이미 끝나 있어 229만 남습니다. `<form onSubmit>`에 맡긴 입력창은 확인이 필요 없습니다.

## 근거

AI 모델 88종이 만든 React 사이트 12,780개([2026년 7월 공개 자료](https://huggingface.co/datasets/lmarena-ai/arena-webdev-preferences))를 조사했습니다.

- 996개가 입력창의 Enter를 직접 처리했고, 조합 여부를 확인하는 곳은 **2개**였습니다.
- 맥의 이벤트 순서를 재생한 브라우저에서 확인 코드 없는 `onKeyDown` 처리기 589개 중 583개가 변환을 확정하기만 하는 Enter에 반응했습니다. `onKeyPress` 24개와 `<form>` 96개는 한 번도 그러지 않았습니다.
- 실제 맥(macOS 15.8, 26.7)에서 애플 한국어·일본어·중국어 입력기로 쳤을 때도 이벤트 순서가 같았습니다. TodoMVC 앱 37개를 맥 두 대의 Chrome에서 74번씩 쳐 본 결과도 모두 예측과 같았습니다. 시험 코드는 [test/real-macos](test/real-macos)에 있습니다.
- 조각 코드는 고장 난 입력창 584개 중 579개를, 소스 수정은 207개 중 204개를 고쳤습니다.

## 한계

- 맥에서는 Chrome과 Safari에서 문제가 생깁니다. 맥의 Firefox는 이 키를 `Process`라고 알리고, Safari는 한국어에 조합 이벤트를 보내지 않아 이 두 경우에는 문제가 없습니다.
- 휴대폰은 시험하지 않았습니다.
- `scan`과 `fix`는 한 파일 안의 함수만 따라갑니다. 다른 파일에서 가져온 처리기는 "읽지 못함"으로 표시합니다.
- `scan`과 `fix`는 입력창에 직접 달린 처리기만 봅니다. 바깥 요소나 `window`에 달린 처리기도 같은 Enter에 반응할 수 있습니다. 이런 경우는 `check`가 찾아내고 조각 코드가 막아 줍니다.
- `check`는 페이지를 연 뒤, 그리고 지정한 버튼을 누른 뒤 보이는 입력창만 검사합니다.
- Vue, Svelte, 일반 HTML은 `check`와 `shim`만 됩니다.

MIT 라이선스
