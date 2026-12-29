#!/usr/bin/env bash
set -euo pipefail

private_repo=gabecorsini/atomic-Entra-SAML-OIDC-testkit
community_repo=gabecorsini/atomicentra-sso-toolkit-community

: "${PRIVATE_RELEASE_TOKEN:?Private GitHub Actions token is missing}"
: "${COMMUNITY_RELEASE_TOKEN:?Set the COMMUNITY_RELEASE_TOKEN Actions secret}"
: "${RELEASE_VERSION:?Enter a release version}"
: "${DEPLOYED_SHA:?Enter the Vercel production commit SHA}"
: "${PUBLIC_NOTES:?Enter public release notes}"

if [[ ! "$RELEASE_VERSION" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  printf 'Use a version such as v1.3.1.\n' >&2
  exit 1
fi

if [[ ! "$DEPLOYED_SHA" =~ ^[a-f0-9]{40}$ || ! "$PUBLIC_NOTES" =~ [^[:space:]] ]]; then
  printf 'Supply the full production commit SHA and nonempty public notes.\n' >&2
  exit 1
fi

private_main=$(GH_TOKEN="$PRIVATE_RELEASE_TOKEN" gh api "repos/$private_repo/git/ref/heads/main" --jq '.object.sha')
if [[ "$private_main" != "$DEPLOYED_SHA" ]]; then
  printf 'The supplied deployment SHA must match the current private main commit.\n' >&2
  exit 1
fi
community_main=$(GH_TOKEN="$COMMUNITY_RELEASE_TOKEN" gh api "repos/$community_repo/git/ref/heads/main" --jq '.object.sha')
if [[ ! "$community_main" =~ ^[a-f0-9]{40}$ ]]; then
  printf 'Could not verify the community main commit.\n' >&2
  exit 1
fi

release_for_version() {
  local repo=$1 token=$2
  GH_TOKEN="$token" gh api --paginate --slurp "repos/$repo/releases?per_page=100" |
    jq -c --arg version "$RELEASE_VERSION" 'flatten | map(select(.tag_name == $version)) | first // null'
}

private_release=$(release_for_version "$private_repo" "$PRIVATE_RELEASE_TOKEN")
community_release=$(release_for_version "$community_repo" "$COMMUNITY_RELEASE_TOKEN")

if [[ "$private_release" != null ]] &&
  ! jq -e --arg sha "$DEPLOYED_SHA" '.target_commitish == $sha' <<< "$private_release" >/dev/null; then
  printf 'That private release already exists with a different target. Review it before continuing.\n' >&2
  exit 1
fi

# Refuse to draft against an existing, unverified tag since GitHub would reuse its target.
for release_repo in "$private_repo" "$community_repo"; do
  if [[ "$release_repo" == "$private_repo" ]]; then
    release=$private_release
    token=$PRIVATE_RELEASE_TOKEN
  else
    release=$community_release
    token=$COMMUNITY_RELEASE_TOKEN
  fi
  if [[ "$release" == null ]]; then
    existing_tag=$(GH_TOKEN="$token" gh api --paginate --slurp "repos/$release_repo/tags?per_page=100" |
      jq -r --arg version "$RELEASE_VERSION" 'flatten[] | select(.name == $version) | .name')
    if [[ -n "$existing_tag" ]]; then
      printf '%s already has tag %s. Review the tag before drafting its release.\n' "$release_repo" "$RELEASE_VERSION" >&2
      exit 1
    fi
  fi
done

if [[ "$private_release" == null ]]; then
  private_release=$(jq -n --arg tag "$RELEASE_VERSION" --arg target "$DEPLOYED_SHA"     '{tag_name: $tag, name: $tag, target_commitish: $target, draft: true, generate_release_notes: true}' |
    GH_TOKEN="$PRIVATE_RELEASE_TOKEN" gh api --method POST "repos/$private_repo/releases" --input -)
fi

if [[ "$community_release" == null ]]; then
  community_release=$(jq -n --arg tag "$RELEASE_VERSION" --arg target "$community_main" --arg notes "$PUBLIC_NOTES"     '{tag_name: $tag, name: $tag, target_commitish: $target, body: $notes, draft: true}' |
    GH_TOKEN="$COMMUNITY_RELEASE_TOKEN" gh api --method POST "repos/$community_repo/releases" --input -)
fi

printf 'Private release: %s\n' "$(jq -r '.html_url' <<< "$private_release")"
printf 'Community release: %s\n' "$(jq -r '.html_url' <<< "$community_release")"
