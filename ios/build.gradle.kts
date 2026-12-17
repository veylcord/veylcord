plugins {
    base
}

val isMacHost = System.getProperty("os.name").equals("Mac OS X", ignoreCase = true)

val theosDir = providers.environmentVariable("THEOS")
    .orElse(providers.systemProperty("user.home").map { "$it/theos" })

val coreFrameworkDir = rootProject.layout.projectDirectory
    .dir("core/build/bin/iosArm64/debugFramework/VeylcordCore.framework")

val coreStaticLib = rootProject.layout.projectDirectory
    .file("core/build/bin/iosArm64/debugStatic/libVeylcordCore.a")

/** The release JS bundle from `:bundle`, shipped next to the tweak. */
val bundleScope = configurations.dependencyScope("releaseBundle")
dependencies.add(bundleScope.name, dependencies.project(":bundle", "releaseBundle"))
val bundleFiles = configurations.resolvable("releaseBundleFiles") { extendsFrom(bundleScope.get()) }
val bundleDir: FileCollection = files(bundleFiles)

/** The loader and its package have the version of the bundle inside. */
val loaderVersion = providers.fileContents(rootProject.layout.projectDirectory.file("bundle/package.json")).asText.map {
    Regex("\"version\"\\s*:\\s*\"([^\"]+)\"").find(it)?.groupValues?.get(1) ?: error("bundle/package.json has no version")
}

val packageTweak = tasks.register<Exec>("packageTweak") {
    group = "build"
    description = "Builds the VeylcordTweak deb with Theos."

    workingDir = layout.projectDirectory.asFile
    commandLine("make", "package", "PACKAGE_VERSION=${loaderVersion.get()}")
    environment("THEOS", theosDir.get())
    environment("VERSION_CODE", loaderVersion.get())
    environment("API_VERSION_CODE", libs.versions.apiVersion.get())
    inputs.files(bundleDir)
    doFirst { environment("VEYLCORD_BUNDLE_DIR", bundleDir.singleFile.absolutePath) }
    if (isMacHost) {
        dependsOn(":core:linkDebugFrameworkIosArm64")
        environment("VEYLCORD_CORE_FW", coreFrameworkDir.asFile.absolutePath)
    } else {
        dependsOn(":core:linkVeylcordCoreStaticIosArm64")
        environment("VEYLCORD_CORE_LIB", coreStaticLib.asFile.absolutePath)
    }

    onlyIf("Theos is installed ($theosDir)") { file(theosDir.get()).isDirectory }
}

tasks.named("assemble") {
    dependsOn(packageTweak)
}

val cleanTheos = tasks.register<Exec>("cleanTheos") {
    group = "build"
    description = "Removes Theos build intermediates (.theos/)."
    workingDir = layout.projectDirectory.asFile
    commandLine("make", "clean")
    environment("THEOS", theosDir.get())
    isIgnoreExitValue = true
}

tasks.named<Delete>("clean") {
    dependsOn(cleanTheos)
}
