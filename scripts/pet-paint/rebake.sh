cd /Users/lennybeadle/AnimalDex-work/pet-look
one(){ s=$1; a=$s; b=""; case $s in domestic-cat|domestic-cat-*) a=domestic-cat-white; b=domestic-cat-grey-tabby;; village-dog*) a=village-dog-white;; esac
/Users/lennybeadle/AnimalDex-work/coats/venv/bin/python -I tools/bake.py $s maps/$s.webp $a $b || echo FAIL $s; }
export -f one; printf '%s\n' "$@" | xargs -P 2 -I{} bash -c 'one {}'
