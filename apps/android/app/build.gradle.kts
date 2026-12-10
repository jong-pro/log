plugins {
    id("com.android.application")
}

val jongproBase = (findProperty("jongproBase") as String?) ?: "https://log.jong.pro"

android {
    namespace = "pro.jong.tenhou"
    compileSdk = 35

    defaultConfig {
        applicationId = "pro.jong.tenhou"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        buildConfigField("String", "JONGPRO_BASE", "\"$jongproBase\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Sideloaded beta: sign with the debug key unless a release signing config is added.
            signingConfig = signingConfigs.getByName("debug")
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
