---
name: keopu
description: >-
  farmassi UI 커밋·푸시·develop 반영. /커푸, 커푸, ui 커밋 푸시,
  develop에 올려, dev에 반영할 때 사용. develop→main(/배)은 하지 않는다.
---

# /커푸

`ui` 작업만 골라 커밋하고 `origin/ui`에 푸시한 뒤, `develop`에 머지·푸시한다.  
끝나면 반드시 `ui`로 돌아온다. **`main`에는 손대지 않는다** (`/배` 담당).

## 언제

사용자가 `/커푸`, `커푸`, 「커밋 푸시」, 「dev에 올려」라고 할 때.

## 하지 말 것

- `main` 머지·푸시
- `git push --force`, `reset --hard`, `--no-verify`
- 관련 없는 dirty 파일까지 같이 커밋
- **다른 채팅·다른 작업의 WIP**를 커밋·스테이징·되돌리기·포맷·머지에 포함하기
- 충돌 난 채로 푸시

## 커밋 범위 — 이번 대화만

`git status`에 보이는 dirty/untracked를 **전부 이번 작업으로 단정하지 않는다.**

- **포함:** 이 대화에서 직접 수정했거나, 사용자가 **파일·주제를 구체적으로** 지목한 것만.
- **제외(기본):** 이 대화와 무관한 dirty. 예: 알림톡/다른 도메인·다른 에이전트 작업으로 보이는 변경, 사용자가 “그건 다른 채팅”이라고 한 것, README·mcp·rules·기획 문서 등 곁다리.
- 사용자가 「py도」「전부」「남은 것도」처럼 **뭉뚱그려** 말해도, dirty가 **여러 관심사**이면 **물어본 뒤** 커밋한다. 추측으로 묶지 않는다.
- 백엔드만/`ehyun` 전용·다른 브랜치 작업으로 보이면 `/커푸`로 훔쳐 가지 말고 확인한다.

## 절차

한 줄에 위험 명령 여러 개 묶지 않는다. 단계마다 실패하면 **즉시 중단**하고 상태를 보고한다.

### 1) 브랜치

```bash
git checkout ui
git status -sb
git diff
git diff --cached
git log -8 --oneline
```

`ui`가 아니면 `ui`로 옮긴 뒤 진행. 머지 충돌 중이면 여기서 멈춘다.

### 2) 커밋 범위 (해당 작업만)

- 위 「커밋 범위 — 이번 대화만」을 따른다. diff를 파일·주제별로 나열한 뒤, 애매하면 **커밋하지 않고 묻는다.**
- 시크릿(`.env`, 키·토큰)은 커밋하지 않는다. 요청돼도 막고 알린다.
- 커밋에 넣지 않기로 한 dirty는 `git add`하지 말고, `stash`/`restore`로 **건드리지 않는다** (다른 채팅 작업 보존).

### 3) 커밋 메시지

diff를 읽고 **최대한 상세히** 쓴다. 최근 `git log` 톤에 맞춘다.

- 제목: `feat:` / `fix:` / `merge(…):` 접두 + **한글** 요약 (why·결과 중심)
- 본문: **무엇을 · 왜 · 화면/사용자에 뭐가 달라지는지**를 구체적으로. 줄여 쓰지 않는다.
- 관심사가 섞이면 **커밋을 여러 개**로 쪼갠다 (각각 해당 파일만 `git add`).
- 함수명·컴포넌트명·경로·API·심볼은 **코드 그대로** 두고, 설명만 한글로 한다. (억지로 번역하지 않음)

```bash
git add <이번-작업-파일만…>
git commit -m "$(cat <<'EOF'
feat: 제목(한글)

본문: 변경 이유와 동작을 상세히.
컴포넌트/함수는 OrderItem, matchDeposit 처럼 코드명 유지.

EOF
)"
```

커밋할 변경이 없으면 커밋은 건너뛰고 푸시·머지만 필요한지 상태를 보고한다.

### 4) `ui` 푸시

```bash
git push -u origin ui
```

### 5) `develop`에 반영

```bash
git fetch origin
git checkout develop
git pull --ff-only origin develop
git merge ui -m "$(cat <<'EOF'
merge(ui): develop에 ui 화면 변경을 반영한다

EOF
)"
git push origin develop
```

- 충돌 → `git merge --abort` 가능하면 되돌리고, 충돌 파일·다음 수를 보고한 뒤 **중단** (푸시 금지).
- fast-forward pull 실패 시 강제 리셋하지 말고 보고 후 중단.

### 6) `ui`로 복귀

```bash
git checkout ui
git status -sb
```

### 7) 보고

짧게: 커밋 해시·제목, 푸시된 브랜치(`ui`, `develop`), 남은 dirty 파일(이번 작업 밖), `main`은 안 올린 것.  
dev 확인(`/배` 전)은 사용자 몫이라고만 짚는다.
