#!/usr/bin/env bash
# Tests for scripts/deploy-tv.sh: argument handling, the default version, and
# whole deploys through a stand-in for ssh. The stand-in plays the VPS with a
# small yomi-tv-activate of its own: it checks the header, the checksum and
# the signature (ssh-keygen -Y verify, namespace yomi-tv-release), refuses an
# installed version and unpacks the archive. The real yomi-tv-activate and
# its checks are tested in the website repository (deploy/test/tv_activate_test.sh).
#
#     bash scripts/test/deploy_tv_test.sh       (macOS or Linux)
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
SOURCE_SCRIPT=$HERE/../deploy-tv.sh
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

TESTS_RUN=0
TESTS_FAILED=0
CURRENT_TEST=""
test_case() {
	CURRENT_TEST=$1
	TESTS_RUN=$((TESTS_RUN + 1))
	printf -- '- %s\n' "$1"
}
fail_test() {
	TESTS_FAILED=$((TESTS_FAILED + 1))
	printf '  FAIL [%s]: %s\n' "$CURRENT_TEST" "$*" >&2
}
assert_eq() { [[ $1 == "$2" ]] || fail_test "${3:-value}: expected '$1', got '$2'"; }
assert_contains() { [[ $1 == *"$2"* ]] || fail_test "${3:-output} does not contain '$2'"$'\n'"--- ${3:-output}:"$'\n'"$1"; }
assert_not_contains() { [[ $1 != *"$2"* ]] || fail_test "${3:-output} unexpectedly contains '$2'"; }

sha256() {
	if command -v sha256sum >/dev/null 2>&1; then sha256sum | cut -d' ' -f1; else shasum -a 256 | cut -d' ' -f1; fi
}

# The VPS: releases, a current symlink and the signers file.
VPS=$WORK/vps
mkdir -p "$VPS/releases"
ssh-keygen -q -t ed25519 -N '' -C release-owner -f "$WORK/signing"
ssh-keygen -q -t ed25519 -N '' -C yomi-tv-manual-deploy -f "$WORK/deploy-key"
printf 'release-owner namespaces="yomi-tv-release" %s\n' "$(cut -d' ' -f1,2 "$WORK/signing.pub")" >"$VPS/signers"
CURRENT=$VPS/current

mkdir -p "$WORK/bin"
# The stand-in for yomi-tv-activate: deploy (stdin: header line + archive),
# --list or --switch <version>.
cat >"$WORK/bin/fake-activate" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
vps=$FAKE_VPS
if [[ ${1:-} == --list ]]; then
	live=$(basename "$(readlink "$vps/current" 2>/dev/null)" 2>/dev/null || true)
	for r in $(ls "$vps/releases" | sort -r); do
		if [[ $r == "$live" ]]; then echo "* $r"; else echo "  $r"; fi
	done
	exit 0
fi
if [[ ${1:-} == --switch ]]; then
	[[ -d $vps/releases/$2 ]] || { echo "release $2 is not installed" >&2; exit 2; }
	ln -sfn "releases/$2" "$vps/current"
	echo "switched to $2"
	exit 0
fi
IFS=' ' read -r version sha sig
cat >"$vps/upload.tar.gz"
if command -v sha256sum >/dev/null 2>&1; then got=$(sha256sum <"$vps/upload.tar.gz" | cut -d' ' -f1)
else got=$(shasum -a 256 <"$vps/upload.tar.gz" | cut -d' ' -f1); fi
[[ $got == "$sha" ]] || { echo "checksum mismatch" >&2; exit 2; }
printf '%s' "$sig" | base64 -d >"$vps/upload.sig" 2>/dev/null || printf '%s' "$sig" | base64 -D >"$vps/upload.sig"
signer=$(ssh-keygen -Y verify -f "$vps/signers" -I release-owner -n yomi-tv-release -s "$vps/upload.sig" <"$vps/upload.tar.gz" 2>&1) ||
	{ echo "signature refused: $signer" >&2; exit 2; }
[[ ! -e $vps/releases/$version ]] || { echo "$version is already installed" >&2; exit 2; }
mkdir "$vps/releases/$version"
tar -xzf "$vps/upload.tar.gz" -C "$vps/releases/$version"
cp "$vps/upload.tar.gz" "$vps/last.tar.gz"
ln -sfn "releases/$version" "$vps/current"
echo "signature of $version verified (signer: release-owner)"
EOF
# ssh: logs its arguments and runs the remote command through the stand-in,
# like the forced command (deploy-tv) or sudo (the admin) would on the VPS.
cat >"$WORK/bin/ssh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"$FAKE_LOG"
while (($#)); do
	case $1 in
	-o | -p | -i) shift 2 ;;
	-t | -T) shift ;;
	*) dest=$1; shift; break ;;
	esac
done
case "$dest $*" in
"deploy-tv@"*" yomi-tv-activate") exec fake-activate ;;
*"@"*" sudo /usr/local/sbin/yomi-tv-activate "*) set -- $*; shift 2; exec fake-activate "$@" </dev/null ;;
*) echo "fake ssh: unexpected $dest $*" >&2; exit 255 ;;
esac
EOF
# npm: logs and "builds" dist/ in the current directory.
cat >"$WORK/bin/npm" <<'EOF'
#!/usr/bin/env bash
printf 'npm %s in %s (YOMI_TV_VERSION=%s)\n' "$*" "$PWD" "${YOMI_TV_VERSION:-}" >>"$FAKE_LOG"
if [[ $* == "run build" ]]; then
	mkdir -p dist/assets
	printf '<!doctype html>built %s %s\n' "$(date +%s)" "$RANDOM" >dist/index.html
	printf 'x\n' >dist/assets/index-1.js
fi
EOF
chmod +x "$WORK/bin/"*
export FAKE_LOG=$WORK/fake.log FAKE_VPS=$VPS
printf '203.0.113.10 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJr655MOQI4qusNuXmpu2jZc0s1BmTRJLaqDh0MzCDvQ\n' >"$WORK/known_hosts"

# A yomi-tv checkout with the script and a build (dist/ is ignored, as here).
TV=$WORK/yomi-tv
mkdir -p "$TV/dist/assets" "$TV/src" "$TV/scripts"
cp "$SOURCE_SCRIPT" "$TV/scripts/deploy-tv.sh"
printf '{\n  "name": "yomi-tv",\n  "version": "0.3.0",\n  "private": true\n}\n' >"$TV/package.json"
printf 'dist/\n' >"$TV/.gitignore"
printf 'x\n' >"$TV/src/main.ts"
printf '<!doctype html><script src="./assets/index-abc.js"></script>\n' >"$TV/dist/index.html"
printf 'console.log(1)\n' >"$TV/dist/assets/index-abc.js"
git -C "$TV" init -q
git -C "$TV" add -A
git -C "$TV" -c user.name=t -c user.email=t@t commit -q -m one
SCRIPT=$TV/scripts/deploy-tv.sh

# deploy_tv <args...>: runs deploy-tv.sh with the stand-ins; sets OUT and RC.
deploy_tv() {
	RC=0
	: >"$FAKE_LOG"
	OUT=$(PATH="$WORK/bin:$PATH" YOMI_KNOWN_HOSTS="$WORK/known_hosts" \
		YOMI_TV_DEPLOY_IDENTITY="$WORK/deploy-key" YOMI_TV_SIGNING_KEY="$WORK/signing" \
		bash "$SCRIPT" "$@" 2>&1 </dev/null) || RC=$?
}

# bad_args "<message part>" <args...>: exits 2 with the message, before any SSH.
bad_args() {
	local want=$1
	shift
	deploy_tv "$@"
	assert_eq 2 "$RC" "exit code for: $*"
	assert_contains "$OUT" "$want" "output for: $*"
	assert_eq "" "$(cat "$FAKE_LOG")" "ssh calls for: $*"
}

current() { basename "$(readlink "$CURRENT" 2>/dev/null)" 2>/dev/null || true; }

test_case "bad arguments are refused before connecting"
bad_args "--host is required" --version v1.0.0
bad_args "unknown option" --host 203.0.113.10 --bogus
bad_args "unknown option" --host 203.0.113.10 --tv-dir ../yomi-tv
bad_args "--host must be" --host "-oProxyCommand=x"
bad_args "--port must be a number" --host 203.0.113.10 --port 22x
bad_args "--user must be" --host 203.0.113.10 --list --user "Bob"
bad_args "exclude each other" --host 203.0.113.10 --list --switch v1
bad_args "invalid version" --host 203.0.113.10 --switch ../v1
bad_args "invalid version" --host 203.0.113.10 --switch "v1;rm"
bad_args "only go with a deploy" --host 203.0.113.10 --list --build
bad_args "only go with a deploy" --host 203.0.113.10 --switch v1.0.0 --version v1.0.0
bad_args "SSH key" --host 203.0.113.10 --identity "$WORK/nokey"
bad_args "SSH key" --host 203.0.113.10 --list --admin-identity "$WORK/nokey"
bad_args "release signing key" --host 203.0.113.10 --signing-key "$WORK/nokey"
bad_args "does not match" --host 203.0.113.10 --version "a/b"
bad_args "does not match" --host 203.0.113.10 --version "20261126T190400Z-5217a6f"
RC=0
OUT=$(PATH="$WORK/bin:$PATH" YOMI_KNOWN_HOSTS="$WORK/missing" bash "$SCRIPT" --host 203.0.113.10 2>&1) || RC=$?
assert_eq 2 "$RC" "exit code without known_hosts"
assert_contains "$OUT" "VPS_KNOWN_HOSTS"

test_case "a deploy signs, streams to deploy-tv and the VPS activates it"
deploy_tv --host 203.0.113.10 --version v1.0.0
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
assert_contains "$OUT" "signature of v1.0.0 verified (signer: release-owner)"
assert_contains "$OUT" "done: v1.0.0 is live"
assert_eq v1.0.0 "$(current)" "current"
assert_eq "$(cat "$TV/dist/index.html")" "$(cat "$CURRENT/index.html")" "deployed index.html"
log=$(cat "$FAKE_LOG")
assert_contains "$log" "StrictHostKeyChecking=yes"
assert_contains "$log" "UserKnownHostsFile=$WORK/known_hosts"
assert_contains "$log" "-i $WORK/deploy-key -o IdentitiesOnly=yes deploy-tv@203.0.113.10 yomi-tv-activate"
assert_not_contains "$log" "sudo"

test_case "the archive: sorted ./ entries, owner 0, modes 0644/0755, fixed times"
listing=$(tar -tvzf "$VPS/last.tar.gz")
assert_contains "$listing" "./index.html"
assert_contains "$listing" "./assets/index-abc.js"
assert_contains "$listing" "-rw-r--r--"
assert_contains "$listing" "drwxr-xr-x"
assert_contains "$listing" "1980"
names=$(tar -tzf "$VPS/last.tar.gz")
assert_eq "$(printf '%s\n' "$names" | LC_ALL=C sort)" "$names" "entry order"
first=$(sha256 <"$VPS/last.tar.gz")
touch "$TV/dist/index.html"
sleep 1
deploy_tv --host 203.0.113.10 --version v1.0.1
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
assert_eq "$first" "$(sha256 <"$VPS/last.tar.gz")" "sha256 of the same dist packed twice"

test_case "an existing version is refused by the VPS"
deploy_tv --host 203.0.113.10 --version v1.0.0
assert_eq 2 "$RC" "exit code"
assert_contains "$OUT" "already installed"

test_case "the default version: package.json version, commit and time without a tag"
deploy_tv --host 203.0.113.10
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
sha=$(git -C "$TV" rev-parse --short HEAD)
[[ $(current) =~ ^v0\.3\.0-g$sha\.manual\.[0-9]{8}T[0-9]{6}Z$ ]] || fail_test "default version without a tag: $(current)"

test_case "the default version: git describe with a tag"
git -C "$TV" tag v0.3.0
sleep 1
deploy_tv --host 203.0.113.10
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
[[ $(current) =~ ^v0\.3\.0-manual\.[0-9]{8}T[0-9]{6}Z$ ]] || fail_test "default version on a tag: $(current)"
printf 'y\n' >>"$TV/src/main.ts"
git -C "$TV" -c user.name=t -c user.email=t@t commit -q -am two
sleep 1
deploy_tv --host 203.0.113.10
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
[[ $(current) =~ ^v0\.3\.0-1\.g[0-9a-f]{7,}\.manual\.[0-9]{8}T[0-9]{6}Z$ ]] || fail_test "default version after a tag: $(current)"

test_case "a dirty checkout is refused unless --force-dirty"
printf 'z\n' >>"$TV/src/main.ts"
deploy_tv --host 203.0.113.10 --version v1.1.0
assert_eq 2 "$RC" "exit code"
assert_contains "$OUT" "uncommitted or untracked changes"
assert_eq "" "$(cat "$FAKE_LOG")" "ssh calls"
sleep 1
deploy_tv --host 203.0.113.10 --force-dirty
assert_eq 0 "$RC" "exit code with --force-dirty"$'\n'"$OUT"
assert_contains "$OUT" "WARNING: deploying a yomi-tv working tree with uncommitted changes"
[[ $(current) =~ ^v0\.3\.0-1\.g[0-9a-f]{7,}\.dirty\.manual\. ]] || fail_test "dirty version: $(current)"
git -C "$TV" checkout -q -- src/main.ts

test_case "--build runs the tests and the build first, with the version"
deploy_tv --host 203.0.113.10 --build --version v1.2.0
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
log=$(cat "$FAKE_LOG")
assert_contains "$log" "npm test in $TV"
assert_contains "$log" "npm run build in $TV (YOMI_TV_VERSION=1.2.0)"
[[ $log == *"npm test"*"npm run build"* ]] || fail_test "npm test must run before the build"
assert_contains "$(cat "$CURRENT/index.html")" "built "
deploy_tv --host 203.0.113.10 --build --skip-tests --version v1.2.1
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
assert_not_contains "$(cat "$FAKE_LOG")" "npm test"

test_case "a dist with a symlink is refused before signing"
ln -s index.html "$TV/dist/link.html"
deploy_tv --host 203.0.113.10 --version v1.3.0
assert_eq 2 "$RC" "exit code"
assert_contains "$OUT" "links?"
assert_eq "" "$(cat "$FAKE_LOG")" "ssh calls"
rm "$TV/dist/link.html"

test_case "no dist: a hint to build"
mv "$TV/dist" "$WORK/dist.away"
deploy_tv --host 203.0.113.10 --version v1.3.0
assert_eq 2 "$RC" "exit code"
assert_contains "$OUT" "pass --build"
mv "$WORK/dist.away" "$TV/dist"

test_case "--list and --switch go to the admin with sudo"
deploy_tv --host 203.0.113.10 --list --user alice --admin-identity "$WORK/deploy-key.pub"
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
assert_contains "$OUT" "* v1.2.1"
assert_contains "$OUT" "  v1.2.0"
log=$(cat "$FAKE_LOG")
assert_contains "$log" "alice@203.0.113.10 sudo /usr/local/sbin/yomi-tv-activate --list"
assert_contains "$log" "-i $WORK/deploy-key.pub -o IdentitiesOnly=yes"
deploy_tv --host 203.0.113.10 --switch v1.2.0 --user alice
assert_eq 0 "$RC" "exit code"$'\n'"$OUT"
assert_eq v1.2.0 "$(current)" "current after --switch"
assert_contains "$(cat "$FAKE_LOG")" "alice@203.0.113.10 sudo /usr/local/sbin/yomi-tv-activate --switch v1.2.0"
deploy_tv --host 203.0.113.10 --switch v4.0.4 --user alice
assert_eq 2 "$RC" "exit code for an unknown release"
assert_contains "$OUT" "not installed"

test_case "the ssh-agent form: a .pub signing key"
if command -v ssh-agent >/dev/null 2>&1; then
	agent=$(ssh-agent -s)
	(
		eval "$agent" >/dev/null
		ssh-add -q "$WORK/signing" 2>/dev/null
		PATH="$WORK/bin:$PATH" YOMI_KNOWN_HOSTS="$WORK/known_hosts" \
			bash "$SCRIPT" --host 203.0.113.10 --identity "$WORK/deploy-key" --signing-key "$WORK/signing.pub" \
			--version v1.4.0 </dev/null >"$WORK/agent.out" 2>&1
		rc=$?
		ssh-agent -k >/dev/null 2>&1 || true
		exit "$rc"
	) && RC=0 || RC=$?
	assert_eq 0 "$RC" "exit code"$'\n'"$(cat "$WORK/agent.out")"
	assert_eq v1.4.0 "$(current)" "current"
else
	echo "  (ssh-agent not available; skipped)"
fi

if ((TESTS_FAILED)); then
	printf '%d of %d test(s) FAILED\n' "$TESTS_FAILED" "$TESTS_RUN" >&2
	exit 1
fi
printf 'all %d tests passed\n' "$TESTS_RUN"
