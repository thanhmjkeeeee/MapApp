pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // Kho của Huawei: chứa com.huawei.hms:wearengine
        maven { url = uri("https://developer.huawei.com/repo/") }
    }
}

rootProject.name = "FitMapNavigation"
include(":core")
include(":app")
