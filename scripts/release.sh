#!/bin/bash
set -e

# Usage: npm run release            -> patch bump
#        npm run release:minor      (or: bash scripts/release.sh minor)
#        npm run release:major      (or: bash scripts/release.sh major)
BUMP=${1:-patch}
BUMP=${BUMP#--}

case "$BUMP" in
  patch | minor | major) ;;
  *)
    echo "Usage: npm run release [-- minor|major] (default: patch)"
    exit 1
    ;;
esac

# Ensure clean working tree
if [ -n "$(git status --porcelain)" ]; then
  echo "Error: Working tree is not clean. Commit or stash changes first."
  exit 1
fi

git checkout main
git fetch origin
git rebase origin/main

# Run the quality gates before cutting a release.
npm run lint
npm run typecheck
npm test

# Bump version (updates package.json + package-lock.json, no tag yet)
npm version "$BUMP" --no-git-tag-version

# Commit and tag
VERSION=$(node -p "require('./package.json').version")
git add package.json package-lock.json
git commit -m "chore: release v$VERSION"
git tag "v$VERSION"

# Push main, then sync the release branch; the push to release triggers npm publish
git push origin main --tags

if git show-ref --verify --quiet refs/heads/release; then
  git checkout release
elif git ls-remote --exit-code --heads origin release >/dev/null 2>&1; then
  git checkout -b release origin/release
else
  git checkout -b release
fi

git rebase main
git push origin release --force-with-lease
git checkout main

echo "v$VERSION pushed to release. GitHub Actions will publish it to npm."
