plugins {
    id("com.android.application")
}

val jongproBase = (findProperty("jongproBase") as String?) ?: "https://log.jong.pro"

// One signing key for every build (CI and local), so a new APK installs over the old one and keeps the app's data.
// Local: jongproKeystore / jongproKeystorePassword in ~/.gradle/gradle.properties. CI: JONGPRO_KEYSTORE(_PASSWORD) env.
// Without either, builds fall back to the machine's debug key (and won't install over a jong.pro-signed build).
fun setting(prop: String, env: String) = (findProperty(prop) as String?) ?: System.getenv(env)
val keystorePath = setting("jongproKeystore", "JONGPRO_KEYSTORE")
val keystorePassword = setting("jongproKeystorePassword", "JONGPRO_KEYSTORE_PASSWORD")
val hasJongproKey = !keystorePath.isNullOrEmpty() && !keystorePassword.isNullOrEmpty() && file(keystorePath).exists()

// Minutes since 2026-01-01 UTC: rises with every build on any machine, so Android never sees a "downgrade".
val buildVersionCode = ((System.currentTimeMillis() / 1000 - 1767225600L) / 60).toInt()

android {
    namespace = "pro.jong.tenhou"
    compileSdk = 35

    defaultConfig {
        applicationId = "pro.jong.tenhou"
        minSdk = 26
        targetSdk = 35
        versionCode = buildVersionCode
        versionName = "0.1.0"
        buildConfigField("String", "JONGPRO_BASE", "\"$jongproBase\"")
    }

    signingConfigs {
        if (hasJongproKey) {
            create("jongpro") {
                storeFile = file(keystorePath!!)
                storePassword = keystorePassword
                keyAlias = "jongpro"
                keyPassword = keystorePassword
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        val signing = if (hasJongproKey) signingConfigs.getByName("jongpro") else signingConfigs.getByName("debug")
        debug {
            signingConfig = signing
        }
        release {
            isMinifyEnabled = false
            signingConfig = signing
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

// The page script is bundled from web/scanner.ts (shares the browser extension's TypeScript).
val buildScanner by tasks.registering(Exec::class) {
    workingDir = rootDir
    environment("ANYRIICHI_BASE", jongproBase)
    environment("COREPACK_ENABLE_DOWNLOAD_PROMPT", "0")
    commandLine("corepack", "pnpm", "build")
    inputs.dir(rootDir.resolve("web"))
    inputs.dir(rootDir.resolve("../extension/src"))
    outputs.file(file("src/main/assets/scanner.js"))
}
tasks.named("preBuild") { dependsOn(buildScanner) }

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
}
