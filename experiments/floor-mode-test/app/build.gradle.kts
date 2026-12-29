plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.uptimo.floor"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.uptimo.floor.test"
        minSdk = 26
        targetSdk = 35
        versionCode = 14
        versionName = "0.5.5-test"
    }
    buildFeatures { buildConfig = true }
    flavorDimensions += "beacon"
    productFlavors {
        // Workers' build: only our signed beacon, Bluetooth "never for location".
        create("standard") { dimension = "beacon"; buildConfigField("boolean", "ACCEPT_IBEACON", "false") }
        // Test only: also accepts a plain iBeacon (e.g. an iPhone running a beacon app). Needs location; can be faked.
        create("iphone") { dimension = "beacon"; buildConfigField("boolean", "ACCEPT_IBEACON", "true"); versionNameSuffix = "-iphone-beacon" }
    }
    buildTypes {
        release { isMinifyEnabled = false }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    // Apache-2.0: QR scanner (journeyapps) on top of ZXing core.
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    testImplementation("junit:junit:4.13.2")
}
