#!/usr/bin/env bash
# Opens the two test apps in a simulated phone, takes a picture of each and fails if one closes.
set -Eeuo pipefail
image='system-images;android-36;google_apis;x86_64'
bin="$ANDROID_HOME/cmdline-tools/latest/bin"
export PATH="$bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
mkdir -p fotos

sudo chmod 666 /dev/kvm
(yes || true) | sdkmanager --install "$image" emulator platform-tools > /dev/null
avdmanager create avd --force --name telefono --package "$image" --device pixel_6 <<< no
emulator -avd telefono -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > fotos/emulador.log 2>&1 &
trap 'adb emu kill > /dev/null 2>&1 || true' EXIT
timeout 300 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
adb shell settings put global window_animation_scale 0

# Chrome without its welcome pages.
adb shell 'echo "chrome --disable-fre --no-first-run --no-default-browser-check" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome

for app in cliente:com.wapsell.app negocios:com.wapsell.negocios; do
  name="${app%%:*}"
  package="${app#*:}.prueba"
  adb install -r "app/build/outputs/apk/$name/debug/app-$name-debug.apk"
  adb shell pm grant "$package" android.permission.POST_NOTIFICATIONS
  adb logcat -c
  adb shell am start -W -n "$package/com.google.androidbrowserhelper.trusted.LauncherActivity"
  sleep 25
  adb exec-out screencap -p > "fotos/$name.png"
  adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity|ResumedActivity' | tee "fotos/$name.txt"
  adb logcat -d > "fotos/$name.log"
  if grep -E "FATAL EXCEPTION|Process: $package" "fotos/$name.log"; then
    echo "::error::$name closed by itself"
    exit 1
  fi
  # Our own screen hands over to Chrome, which shows the site.
  grep -q 'com.android.chrome' "fotos/$name.txt"
  adb shell am force-stop com.android.chrome
done
