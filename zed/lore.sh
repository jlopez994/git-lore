#!/bin/sh
# Actions for the "Custom Commands" menu of Zed's Git Graph. tasks.json runs them as
# `git -c alias.lore=!~/.config/zed-lore/lore.sh lore <action> <sha|ref>`, so Git's own sh runs them, on Windows too.
# No spaces in that argument: PowerShell 7 splits it and expands the ~ of the second half.
set -u

fallo() { printf '%s\n' "$*" >&2; exit 1; }
pregunta() { printf '%s ' "$1" >&2; IFS= read -r r || r=; printf '%s' "$r" | tr -d '\r'; }
si() { case $(pregunta "$1 [y/N]") in y|Y|yes|s|S|si|sí) return 0 ;; *) return 1 ;; esac; }
existe() { git show-ref --verify --quiet "$1"; }
actual() { h=$(git symbolic-ref --quiet HEAD) && printf '%s' "${h#refs/heads/}"; }

# Zed passes the ref as %D shows it (main, origin/main, v1.0) or, with log.decorate=full, in full (refs/heads/main).
clasificar() {
  case $1 in
    refs/heads/*) tipo=local; nombre=${1#refs/heads/} ;;
    refs/remotes/*) tipo=remota; nombre=${1#refs/remotes/} ;;
    refs/tags/*) tipo=tag; nombre=${1#refs/tags/} ;;
    *)
      nombre=$1 tipo= n=0
      existe "refs/tags/$1" && tipo=tag n=$((n + 1))
      existe "refs/remotes/$1" && tipo=remota n=$((n + 1))
      existe "refs/heads/$1" && tipo=local n=$((n + 1))
      [ "$n" -gt 0 ] || fallo "Cannot find the ref $1."
      [ "$n" -eq 1 ] || fallo "$1 is both a branch and a tag: run git yourself with the full ref." ;;
  esac
  case $tipo in local) completo=refs/heads/$nombre ;; remota) completo=refs/remotes/$nombre ;; tag) completo=refs/tags/$nombre ;; esac
  simbolico=
  [ "$tipo" = remota ] || return 0
  partir "$nombre"
  if [ "$rama" = HEAD ]; then
    simbolico=$nombre
    nombre=$(git symbolic-ref --short "refs/remotes/$nombre") || fallo "$nombre does not point to a branch."
    partir "$nombre"
    completo=refs/remotes/$nombre
  fi
}

# origin/feature/x -> remoto=origin rama=feature/x (the longest matching remote wins)
partir() {
  remoto=
  for r in $(git remote); do
    case $1 in "$r"/*) [ ${#r} -gt ${#remoto} ] && remoto=$r ;; esac
  done
  [ -n "$remoto" ] || fallo "$1 does not belong to any remote."
  rama=${1#"$remoto"/}
}

# git switch; if local changes block it, offer to stash them, switch and apply them again
cambiar() {
  # LC_ALL=C so git's message is recognised whatever its language
  if salida=$(LC_ALL=C git switch "$@" 2>&1); then printf '%s\n' "$salida"; return 0; fi
  printf '%s\n' "$salida" >&2
  case $salida in *"would be overwritten"*) ;; *) exit 1 ;; esac
  si "Stash your changes, switch and apply them again?" || exit 1
  antes=$(git rev-parse -q --verify refs/stash)
  git stash push --include-untracked -m "Git Lore: autostash" || exit 1
  [ "$(git rev-parse -q --verify refs/stash)" != "$antes" ] || fallo "Nothing could be stashed, so nothing was switched."
  if ! git switch "$@"; then
    git stash pop || fallo "Could not switch. Your changes are still in the stash."
    exit 1
  fi
  git stash pop || fallo "Switched, but your changes did not apply cleanly and are still in the stash: resolve the conflicts."
}

[ $# -eq 2 ] || fallo "Usage: lore <action> <sha|ref>"
accion=$1
objetivo=$2

case $accion in
  rama)
    nueva=$(pregunta "New branch name:")
    [ -n "$nueva" ] || fallo "No name given, nothing created."
    git check-ref-format --branch "$nueva" >/dev/null || fallo "\"$nueva\" is not a valid branch name."
    existe "refs/heads/$nueva" && fallo "The branch $nueva already exists."
    cambiar -c "$nueva" "$objetivo" ;;

  checkout-commit) cambiar --detach "$objetivo" ;;

  cherry-pick) git cherry-pick "$objetivo" ;;

  revert) git revert --no-edit "$objetivo" ;;

  reset)
    destino=$(actual) || fallo "HEAD is detached: there is no branch to move."
    antes=$(git rev-parse HEAD)
    case $(pregunta "Move $destino to $(git rev-parse --short "$objetivo"). Mode: [s]oft, [m]ixed or [h]ard (m):") in
      s|soft) modo=soft ;;
      ''|m|mixed) modo=mixed ;;
      h|hard)
        si "Hard discards every uncommitted change. Sure?" || exit 1
        modo=hard ;;
      *) fallo "Unknown mode." ;;
    esac
    git reset "--$modo" "$objetivo" || exit 1
    echo "To undo it: git reset --$modo $antes" ;;

  checkout)
    clasificar "$objetivo"
    case $tipo in
      local) cambiar "$nombre" ;;
      tag) cambiar --detach "$nombre" ;;
      remota)
        git fetch "$remoto" "+refs/heads/$rama:$completo" || echo "Could not fetch $nombre: using the copy from the last fetch."
        if ! existe "refs/heads/$rama"; then
          cambiar -c "$rama" --track "$nombre"
          exit 0
        fi
        cambiar "$rama"
        # the local branch brings in the remote one only when that is a fast-forward
        if git merge-base --is-ancestor HEAD "$completo"; then
          git merge --ff-only "$completo"
        elif git merge-base --is-ancestor "$completo" HEAD; then
          echo "$rama is already ahead of $nombre: nothing to bring in."
        else
          echo "$rama and $nombre have diverged: left as is. Use \"Merge $nombre into current branch\" to join them."
        fi ;;
    esac ;;

  merge)
    clasificar "$objetivo"
    [ "$tipo" = local ] && [ "$nombre" = "$(actual)" ] && fallo "$nombre is the current branch."
    git merge "$completo" ;;

  borrar)
    clasificar "$objetivo"
    case $tipo in
      local)
        [ "$nombre" = "$(actual)" ] && fallo "Cannot delete the current branch."
        if salida=$(LC_ALL=C git branch -d "$nombre" 2>&1); then printf '%s\n' "$salida"; exit 0; fi
        printf '%s\n' "$salida" >&2
        case $salida in *"not fully merged"*) ;; *) exit 1 ;; esac
        si "It is not merged. Delete it anyway (its commits will only remain in the reflog)?" || exit 1
        git branch -D "$nombre" ;;
      remota)
        [ -z "$simbolico" ] || fallo "$simbolico is a pointer to $nombre, not a branch: nothing deleted."
        si "This deletes $rama on $remoto for everyone. Sure?" || exit 1
        git push "$remoto" --delete "$rama" ;;
      tag)
        si "Delete the local tag $nombre? (the remote one, if any, stays)" || exit 1
        git tag -d "$nombre" ;;
    esac ;;

  fetch)
    clasificar "$objetivo"
    case $tipo in
      local)
        local_=$nombre
        remoto=$(git config "branch.$local_.remote") || fallo "$local_ does not track a remote branch."
        [ "$remoto" != . ] || fallo "$local_ tracks a local branch, not a remote."
        rama=$(git config "branch.$local_.merge") || fallo "$local_ does not track a remote branch."
        rama=${rama#refs/heads/} ;;
      remota)
        local_=$rama
        existe "refs/heads/$local_" || fallo "There is no local branch $local_: use Checkout."
        ;;
      tag) fallo "A tag cannot be fetched into: pick a branch." ;;
    esac
    [ "$local_" = "$(actual)" ] && fallo "$local_ is the current branch: use Pull."
    # fetch remote branch:local only fast-forwards; otherwise git refuses and touches nothing
    git fetch "$remoto" "refs/heads/$rama:refs/heads/$local_" ;;

  *) fallo "Unknown action: $accion" ;;
esac
