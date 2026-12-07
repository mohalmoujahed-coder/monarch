#!/usr/bin/env python3
"""Configures the generated Android/iOS shells of a MONARCH Flutter app (idempotent).

usage: configure_platforms.py <app_dir> <display_name> <application_id> [--camera]
 - app label / bundle display name, INTERNET permission, CAMERA (merchant scanner)
 - cleartext HTTP allowed ONLY for local development hosts (10.0.2.2 / localhost); production must be HTTPS
 - release signing read from android/key.properties (never committed). Without it the release build falls back to the
   debug key and is therefore a TEST build only — not uploadable to Google Play.
 - launcher icons (crown on night) generated from the brand colours.
"""
import os, re, sys
from PIL import Image, ImageDraw

app, name, appid = sys.argv[1], sys.argv[2], sys.argv[3]
camera = '--camera' in sys.argv
A = os.path.join(app, 'android', 'app')

# ── AndroidManifest
mf = os.path.join(A, 'src', 'main', 'AndroidManifest.xml'); s = open(mf).read()
s = re.sub(r'android:label="[^"]*"', f'android:label="{name}"', s)
perms = '    <uses-permission android:name="android.permission.INTERNET"/>\n'
if camera: perms += '    <uses-permission android:name="android.permission.CAMERA"/>\n    <uses-feature android:name="android.hardware.camera" android:required="false"/>\n'
s = re.sub(r'\s*<uses-permission[^>]*/>|\s*<uses-feature[^>]*/>', '', s)
s = s.replace('<manifest xmlns:android="http://schemas.android.com/apk/res/android">', '<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n' + perms.rstrip('\n'), 1)
if 'networkSecurityConfig' not in s:
    s = s.replace('android:icon="@mipmap/ic_launcher"', 'android:icon="@mipmap/ic_launcher"\n        android:networkSecurityConfig="@xml/network_security_config"\n        android:allowBackup="false"', 1)
# url_launcher package visibility (tel:, https:, mailto:)
if '<queries>' in s and 'android.intent.action.DIAL' not in s:
    s = s.replace('<queries>', '<queries>\n        <intent><action android:name="android.intent.action.DIAL"/><data android:scheme="tel"/></intent>\n        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="https"/></intent>\n        <intent><action android:name="android.intent.action.SENDTO"/><data android:scheme="mailto"/></intent>', 1)
open(mf, 'w').write(s)
os.makedirs(os.path.join(A, 'src', 'main', 'res', 'xml'), exist_ok=True)
open(os.path.join(A, 'src', 'main', 'res', 'xml', 'network_security_config.xml'), 'w').write('''<?xml version="1.0" encoding="utf-8"?>
<!-- Production traffic is HTTPS only. Cleartext is permitted solely for local development servers
     (Android emulator host 10.0.2.2 and localhost). -->
<network-security-config>
    <base-config cleartextTrafficPermitted="false"/>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">10.0.2.2</domain>
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
    </domain-config>
</network-security-config>
''')

# ── Gradle: id, minSdk 23, Java 17, release signing from key.properties
g = os.path.join(A, 'build.gradle.kts'); s = open(g).read()
s = re.sub(r'namespace = "[^"]*"', f'namespace = "{appid}"', s)
s = re.sub(r'applicationId = "[^"]*"', f'applicationId = "{appid}"', s)
s = s.replace('minSdk = flutter.minSdkVersion', 'minSdk = 23')
s = s.replace('JavaVersion.VERSION_11', 'JavaVersion.VERSION_17')
if 'keystoreProperties' not in s:
    s = 'import java.util.Properties\nimport java.io.FileInputStream\n\n' + s
    s = s.replace('android {', '''// Release signing: create android/key.properties (storeFile, storePassword, keyAlias, keyPassword) — never commit it.
val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
if (keystorePropertiesFile.exists()) keystoreProperties.load(FileInputStream(keystorePropertiesFile))

android {''', 1)
    s = re.sub(r'    buildTypes \{.*?\n    \}\n', '''    signingConfigs {
        if (keystorePropertiesFile.exists()) {
            create("release") {
                keyAlias = keystoreProperties["keyAlias"] as String
                keyPassword = keystoreProperties["keyPassword"] as String
                storeFile = file(keystoreProperties["storeFile"] as String)
                storePassword = keystoreProperties["storePassword"] as String
            }
        }
    }

    buildTypes {
        release {
            // Without key.properties this falls back to the debug key → TEST build only (not for Google Play).
            signingConfig = if (keystorePropertiesFile.exists()) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
            isMinifyEnabled = false
            isShrinkResources = false
        }
    }
''', s, count=1, flags=re.S)
open(g, 'w').write(s)
gi = os.path.join(app, 'android', '.gitignore')
gs = open(gi).read() if os.path.exists(gi) else ''
if 'key.properties' not in gs: open(gi, 'a').write('\nkey.properties\n*.jks\n*.keystore\n')

# Gradle JVM memory (2 GB build machine)
gp = os.path.join(app, 'android', 'gradle.properties'); s = open(gp).read()
s = re.sub(r'org\.gradle\.jvmargs=.*', 'org.gradle.jvmargs=-Xmx1536M -XX:MaxMetaspaceSize=512m -XX:+HeapDumpOnOutOfMemoryError', s)
if 'org.gradle.workers.max' not in s: s += '\norg.gradle.workers.max=2\nkotlin.daemon.jvmargs=-Xmx512M\n'
open(gp, 'w').write(s)

# ── iOS
ip = os.path.join(app, 'ios', 'Runner', 'Info.plist'); s = open(ip).read()
s = re.sub(r'(<key>CFBundleDisplayName</key>\s*<string>)[^<]*', r'\g<1>' + name, s)
add = ''
if camera and 'NSCameraUsageDescription' not in s:
    add += '\t<key>NSCameraUsageDescription</key>\n\t<string>MONARCH Partner uses the camera to scan customers\' coupon QR codes. / يستخدم التطبيق الكاميرا لمسح رمز QR لكوبونات العملاء.</string>\n'
if 'LSApplicationQueriesSchemes' not in s:
    add += '\t<key>LSApplicationQueriesSchemes</key>\n\t<array><string>tel</string><string>https</string><string>mailto</string></array>\n'
if 'CFBundleLocalizations' not in s:
    add += '\t<key>CFBundleLocalizations</key>\n\t<array><string>ar</string><string>en</string></array>\n'
if 'NSAppTransportSecurity' not in s:
    add += '\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n\t</dict>\n'
s = s.replace('</dict>\n</plist>', add + '</dict>\n</plist>')
open(ip, 'w').write(s)
pb = os.path.join(app, 'ios', 'Runner.xcodeproj', 'project.pbxproj'); s = open(pb).read()
s = s.replace('IPHONEOS_DEPLOYMENT_TARGET = 12.0;', 'IPHONEOS_DEPLOYMENT_TARGET = 13.0;')
s = re.sub(r'PRODUCT_BUNDLE_IDENTIFIER = app\.monarch\.monarch[A-Za-z]+;', f'PRODUCT_BUNDLE_IDENTIFIER = {appid};', s)
s = re.sub(r'PRODUCT_BUNDLE_IDENTIFIER = app\.monarch\.monarch[A-Za-z]+\.RunnerTests;', f'PRODUCT_BUNDLE_IDENTIFIER = {appid}.RunnerTests;', s)
open(pb, 'w').write(s)

# ── launcher icons: gold crown on night (merchant: night crown on gold → distinguishable on the home screen)
night, gold, purple = (13, 13, 26), (214, 180, 106), (108, 43, 217)
bg, fg = (night, gold) if not camera else (gold, night)
def icon(px):
    S = 1024; im = Image.new('RGBA', (S, S), bg + (255,)); d = ImageDraw.Draw(im)
    pts = [(232, 690), (232, 360), (382, 500), (512, 300), (642, 500), (792, 360), (792, 690)]
    d.polygon(pts, fill=fg)
    d.rounded_rectangle((232, 720, 792, 790), 18, fill=fg)
    for x, y in [(232, 330), (512, 270), (792, 330)]: d.ellipse((x - 34, y - 34, x + 34, y + 34), fill=fg)
    d.ellipse((480, 560, 544, 624), fill=purple if not camera else night)
    return im.resize((px, px), Image.LANCZOS)
for dpi, px in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    icon(px).convert('RGB').save(os.path.join(A, 'src', 'main', 'res', f'mipmap-{dpi}', 'ic_launcher.png'))
ic = os.path.join(app, 'ios', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset')
for f in os.listdir(ic):
    if f.endswith('.png'):
        p = os.path.join(ic, f); w = Image.open(p).size[0]; icon(w).convert('RGB').save(p)
print('configured', app, name, appid, 'camera' if camera else '')
