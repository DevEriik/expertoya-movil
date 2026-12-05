# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# Reglas conservadoras para R8/ProGuard. El objetivo es evitar que la
# minificación rompa clases cargadas por reflexión (React Native, WebRTC,
# Reanimated, Firebase, módulos nativos con autolinking, etc.).

# --- React Native core ---
-keep class com.facebook.react.** { *; }
-keep class com.facebook.hermes.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.react.fabric.** { *; }

# Métodos expuestos al bridge (@ReactMethod) y props de componentes.
-keepclassmembers class * {
    @com.facebook.react.bridge.ReactMethod <methods>;
}
-keepclassmembers class * {
    @com.facebook.react.uimanager.annotations.ReactProp <methods>;
    @com.facebook.react.uimanager.annotations.ReactPropGroup <methods>;
}

# Módulos nativos y view managers registrados por autolinking.
-keep class * extends com.facebook.react.bridge.ReactContextBaseJavaModule { *; }
-keep class * extends com.facebook.react.bridge.BaseJavaModule { *; }
-keep class * extends com.facebook.react.uimanager.ViewManager { *; }

# --- Daily / WebRTC ---
-keep class com.daily.** { *; }
-keep class co.daily.** { *; }
-keep class org.webrtc.** { *; }
-keep class com.oney.WebRTCModule.** { *; }
-dontwarn com.daily.**
-dontwarn co.daily.**
-dontwarn org.webrtc.**
-dontwarn com.oney.**

# --- Reanimated / Gesture Handler / Worklets / Screens ---
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.gesturehandler.** { *; }
-keep class com.swmansion.worklets.** { *; }
-keep class com.swmansion.rnscreens.** { *; }
-keep class com.th3rdwave.safeareacontext.** { *; }
-dontwarn com.swmansion.**

# --- Expo (no está instalado hoy; se mantiene por compatibilidad) ---
-keep class expo.** { *; }
-dontwarn expo.**

# --- OkHttp / Okio ---
-keep class okhttp3.** { *; }
-keep interface okhttp3.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**

# --- Firebase / Notifee ---
-keep class io.invertase.firebase.** { *; }
-keep class io.invertase.notifee.** { *; }
-dontwarn io.invertase.firebase.**
-dontwarn io.invertase.notifee.**

# --- Módulos nativos instalados ---
-keep class com.ocetnik.timer.** { *; }
-keep class org.linusu.** { *; }
-keep class com.lugg.RNCConfig.** { *; }
-keep class com.oblador.keychain.** { *; }
-keep class com.oblador.vectoricons.** { *; }
-keep class com.agontuk.RNFusedLocation.** { *; }
-keep class com.imagepicker.** { *; }
-keep class com.reactnativedocumentpicker.** { *; }
-keep class com.reactcommunity.rndatetimepicker.** { *; }
-keep class com.reactnativecommunity.webview.** { *; }
-keep class org.asyncstorage.** { *; }
-keep class com.margelo.nitro.** { *; }
-keep class com.margelo.nitro.audiorecorderplayer.** { *; }
-keep class com.zoontek.rnbootsplash.** { *; }

# --- Puentes JavaScript / anotaciones ---
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-dontwarn javax.annotation.**
