package app.veylcord.plugins

/**
 * Why a dependency cannot be satisfied.
 *
 * @param code [PluginErrorCodes]
 */
class DependencyProblem(val code: String, val reason: String)

class LoadOrder(
    /** Plugin IDs in load order. */
    val ordered: List<String>,
    /** Plugins that cannot load, with the *required* dependency problems that stopped them. */
    val dropped: Map<String, List<DependencyProblem>>,
    /** Plugins in a dependency cycle. */
    val cycles: Set<String>,
    /**
     * The dependencies a plugin may link.
     *
     * May have less entries than [PluginDependencyGraph.satisfiedDependencies]. An optional dependency may've failed
     * at load time.
     */
    val satisfied: Map<String, Set<String>>,
)

/**
 * The plugin dependency graph.
 *
 * This only answers if *could* A link B (if B satisfies A), per the manifests as they are now.
 *
 * You may be looking for the host's realized class loader chain instead, which is what actually chained into A.
 */
class PluginDependencyGraph(private val manifests: Map<String, PluginManifest>) {

    /** Whether [id] is known to the graph at all. */
    fun has(id: String): Boolean = id in manifests

    /** Why [dependentId] cannot link [depId] right now, or `null` when it can or isn't a dependent. */
    fun problem(dependentId: String, depId: String): DependencyProblem? {
        val dep = manifests[dependentId]?.dependencies?.get(depId) ?: return null
        return problemOf(depId, dep, manifests[depId]?.version)
    }

    /**
     * Dependencies of [id] that are present and in range, required and optional.
     *
     * If you're looking to determine plugin loading order, use [LoadOrder.satisfied].
     */
    fun satisfiedDependencies(id: String): Set<String> =
        dependenciesOf(id).filterKeys { depId -> problem(id, depId) == null }.keys

    /** Optional dependencies of [id] that are installed at a version outside the declared range. */
    fun unsatisfiedOptionalDependencies(id: String): Set<String> =
        dependenciesOf(id)
            .filterValues { it.optional }
            .filterKeys { depId -> has(depId) && problem(id, depId) != null }
            .keys

    fun requiredDependencies(id: String): Set<String> =
        dependenciesOf(id).filterValues { !it.optional }.keys

    /** Every plugin that requires [id], transitively. */
    fun requiredDependents(id: String): Set<String> {
        val found = mutableSetOf(id)

        var changed = true
        while (changed) {
            changed = false
            for ((dependentId, manifest) in manifests) {
                if (dependentId in found) continue
                val requiresDropped = manifest.dependencies.any { (depId, dep) ->
                    !dep.optional && depId in found
                }
                if (requiresDropped) {
                    found += dependentId
                    changed = true
                }
            }
        }

        return found - id
    }

    /** Direct dependents declaring [id] as an optional dependency it satisfies. */
    fun satisfiedOptionalDependents(id: String): Set<String> = buildSet {
        for ((dependentId, manifest) in manifests) {
            val dep = manifest.dependencies[id] ?: continue
            if (!dep.optional) continue
            if (problem(dependentId, id) == null) add(dependentId)
        }
    }

    /**
     * Orders every plugin so dependencies load before dependents.
     *
     * Unsatisfiable required dependencies will drop the dependent, and dropping one can unsatisfy its dependents,
     * causing a cascade. Optional dependencies will not drop a dependent. They simply won't appear in
     * [LoadOrder.satisfied].
     */
    fun loadOrder(): LoadOrder {
        val droppedIds = mutableSetOf<String>()

        // A dropped dependency is considered absent.
        fun problemIn(depId: String, dep: PluginDependency) =
            problemOf(depId, dep, if (depId in droppedIds) null else manifests[depId]?.version)

        fun requiredProblems(manifest: PluginManifest) = manifest.dependencies
            .filterValues { !it.optional }
            .mapNotNull { (depId, dep) -> problemIn(depId, dep) }

        do {
            val changed = manifests
                .filter { (id, manifest) -> id !in droppedIds && requiredProblems(manifest).isNotEmpty() }
                .keys
            droppedIds += changed
        } while (changed.isNotEmpty())

        // Only now all the dropped ones are known, so the problems don't depend on the order of the plugins.
        val (droppedManifests, loadable) = manifests.entries.partition { it.key in droppedIds }
        val dropped = droppedManifests.associate { (id, manifest) -> id to requiredProblems(manifest) }
        val satisfied = loadable.associate { (id, manifest) ->
            id to manifest.dependencies.filter { (depId, dep) -> problemIn(depId, dep) == null }.keys
        }

        val remaining = manifests.keys.filterTo(mutableSetOf()) { it !in dropped }
        val ordered = mutableListOf<String>()
        val cycles = mutableSetOf<String>()

        while (remaining.isNotEmpty()) {
            val ready = remaining.filter { id ->
                dependenciesOf(id).none { (depId, dep) ->
                    depId in remaining && depId != id &&
                            (!dep.optional || depId in satisfied[id].orEmpty())
                }
            }

            // Nothing can go next, so everything left points at something else left.
            if (ready.isEmpty()) {
                cycles += remaining
                break
            }

            ordered += ready
            remaining -= ready.toSet()
        }

        return LoadOrder(ordered, dropped, cycles, satisfied)
    }

    private fun dependenciesOf(id: String): Map<String, PluginDependency> =
        manifests[id]?.dependencies.orEmpty()

    /** @param version the dependency's installed version, or `null` when it is absent. */
    private fun problemOf(depId: String, dep: PluginDependency, version: Version?): DependencyProblem? = when {
        version == null -> DependencyProblem(
            PluginErrorCodes.DEPENDENCY_MISSING,
            "missing dependency '$depId'",
        )

        !dep.version.satisfies(version) -> DependencyProblem(
            PluginErrorCodes.DEPENDENCY_UNSATISFIED,
            "dependency '$depId' version $version does not satisfy '${dep.version}'",
        )

        else -> null
    }
}
