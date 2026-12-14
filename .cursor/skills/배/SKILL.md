---
name: bae
description: >-
  farmassi develop을 main에 머지·푸시(운영 반영). /배, 배, develop main 머지,
  운영에 올려, 배포할 때 사용. 커밋·ui→develop(/커푸)은 하지 않는다.
---

# /배

`develop` → `main` 머지·푸시로 운영(`farmassi.kr`)에 올린다.  
끝나면 반드시 `ui`로 돌아온다. **커밋·`ui`→`develop`은 하지 않는다** (`/커푸` 담당).

## 언제

사용자가 `/배`, `배`, 「develop main 머지」, 「운영에 올려」라고 하고, **dev 확인을 이미 끝낸 뒤**일 때.

## 하지 말 것

- 새 기능 커밋, `ui`→`develop` 머지
- `git push --force`, `reset --hard`, `--no-verify`
- 충돌 난 채로 푸시
- 사용자가 dev 확인 전이라고 하면 진행하지 말고 확인한다

## 절차

한 줄에 위험 명령 여러 개 묶지 않는다. 실패 시 **즉시 중단**하고 상태를 보고한다.

### 1) 사전 확인

```bash
git status -sb
git fetch origin
git log --oneline origin/main..origin/develop | head -40
git rev-list --left-right --count origin/main...origin/develop
```

- dirty로 머지가 막히면 stash/커밋을 강요하지 말고 보고 후 중단(또는 사용자 확인).
- `develop`이 `main`보다 앞선 커밋이 없으면 머지할 게 없다고 알리고 `ui`로 돌아가 종료.

### 2) `main`에 `develop` 반영

```bash
git checkout main
git pull --ff-only origin main
git merge develop -m "$(cat <<'EOF'
merge(develop): 운영에 develop 검증분을 반영한다

EOF
)"
git push origin main
```

- 충돌 → 가능하면 `git merge --abort`, 충돌 요약을 보고하고 **중단**.
- pull/merge/push는 한 번에 하나씩.

### 3) `ui`로 복귀

```bash
git checkout ui
git status -sb
```

### 4) 보고

짧게: 머지 커밋(있으면), `main` 푸시 여부, `origin/main..`에 올라간 요약, 현재 브랜치가 `ui`인지.
