#!/bin/zsh
# Donne un nouveau numéro de version à tous les fichiers du site, pour que les navigateurs
# et l'iPhone prennent toujours la dernière version complète (jamais un mélange).
# usage : ./version.sh            (numéro = date et heure)
cd "${0:A:h}"
V=$(date +%Y%m%d%H%M)
sed -i '' -E "s/\?v=[0-9]+/?v=$V/g" index.html app.js sw.js
sed -i '' -E "s/const VERSION = \"qg-[0-9]+\"/const VERSION = \"qg-$V\"/" sw.js
echo "version $V"
