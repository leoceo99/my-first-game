// 파이브릿지 안드로이드 앱.
// 빌드하기 전에 tools/build-apps.sh 를 먼저 돌려서 app/src/main/assets/web 를 채워야 해요.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "PyBridge"
include(":app")
