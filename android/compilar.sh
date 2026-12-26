#!/bin/sh
# Compila y firma la APK.  Uso:  sh compilar.sh /ruta/a/la-llave.keystore [alias]
# Pide la contraseña de la llave. La llave NUNCA se sube al repositorio.
# Necesita: javac, aapt, dx (o dalvik-exchange), zipalign, apksigner y un android.jar (API 23 o más).
set -eu
[ $# -ge 1 ] || { echo "Uso: sh compilar.sh llave.keystore [alias]"; exit 1; }
KEY=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
ALIAS=${2:-}
cd "$(dirname "$0")"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
# framework de Android 10 o más, para los atributos nuevos del manifiesto
RES_JAR=${ANDROID_RES_JAR:-/usr/share/android-framework-res/framework-res.apk}
DX=$(command -v dalvik-exchange || command -v dx)
OUT=$(mktemp -d)
mkdir "$OUT/classes"
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -encoding utf-8 -d "$OUT/classes" src/com/lasguaras/app/*.java
"$DX" --dex --output="$OUT/classes.dex" "$OUT/classes"
aapt package -f -M AndroidManifest.xml -S res -I "$RES_JAR" -F "$OUT/app.apk"
(cd "$OUT" && aapt add app.apk classes.dex >/dev/null)
zipalign -f 4 "$OUT/app.apk" "$OUT/aligned.apk"
apksigner sign --ks "$KEY" ${ALIAS:+--ks-key-alias "$ALIAS"} --out ../public/LasGuaras.apk "$OUT/aligned.apk"
rm -f ../public/LasGuaras.apk.idsig
rm -rf "$OUT"
# la web compara esto con la app instalada para avisar que hay una versión nueva
CODE=$(sed -n 's/.*android:versionCode="\([0-9]*\)".*/\1/p' AndroidManifest.xml)
NAME=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml)
printf '{ "code": %s, "name": "%s" }\n' "$CODE" "$NAME" > ../public/version.json
apksigner verify --print-certs ../public/LasGuaras.apk | grep -i 'SHA-256'
echo "Listo: public/LasGuaras.apk (la huella debe empezar con c242b6be)"
