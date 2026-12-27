# sh dung.sh <thư mục có node_modules/three> <esbuild>
"$2" "$(dirname "$0")/mau.js" --bundle --minify --format=iife --target=es2022 --alias:three="$1/node_modules/three" --outfile="$(dirname "$0")/../mo/mau.js"
