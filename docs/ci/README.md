# CI

GitHub Actions отключён на этой ветке: токен, которым пушит агент, не имеет права
`workflows`, а GitHub запрещает создавать или изменять файлы в `.github/workflows/`
такому токену. Файл пайплайна лежит здесь, готовый к переносу.

Чтобы включить CI, выполните в корне репозитория:

```bash
mkdir -p .github/workflows
cp docs/ci/ci.yml .github/workflows/ci.yml
git add .github/workflows/ci.yml
git commit -m "ci: typecheck, тесты и бюджет размера бандла"
git push
```

Пайплайн делает ровно то же, что `npm run verify` локально: `typecheck` → `test`
(vitest) → `build` и падает, если `dist/index.html` вырастает сверх 6,5 МБ.
