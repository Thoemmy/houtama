<template>
    <div class="image-page">
        <router-link v-if="$root.isMobile" :to="listLink" class="image-page__back">
            <font-awesome-icon icon="arrow-left" aria-hidden="true" /> {{ $t("images") }}
        </router-link>

        <header class="image-page__head">
            <div class="image-page__title-wrap">
                <h1 class="image-page__title">{{ title }}</h1>
                <div v-if="image" class="image-page__facts">
                    <code v-for="tag in tagLabels" :key="tag" class="image-page__tag">{{ tag }}</code>
                    <span>{{ formatBytes(image.sizeBytes) }}</span>
                    <span v-if="platform">· {{ platform }}</span>
                    <span v-if="image.createdAt" :title="localDateTime(image.createdAt)">· {{ $t("imageBuiltAgo", [ shortDuration(Date.now() - new Date(image.createdAt).getTime()) ]) }}</span>
                    <span v-if="pin" class="image-page__pinned" :title="pin.core ? $t('pinCore') : $t('pinnedImagesDesc')"><font-awesome-icon icon="thumbtack" aria-hidden="true" /> {{ $t("imagePinnedChip") }}</span>
                </div>
            </div>
            <DkMenu v-if="image" class="image-page__more" size="sm" variant="outline-neutral" icon="ellipsis" align="end" floating :aria-label="`${$t('actions')}: ${title}`">
                <DkMenuItem v-if="image.tags.length > 0 && $root.can('editor')" icon="cloud-arrow-down" class="image-page__pull" :disabled="!!pulling" @click="pull(image.tags[0])">{{ $t("imagePullAgain") }}</DkMenuItem>
                <DkMenuItem v-if="image.tags.length > 0" icon="copy" class="image-page__copy" @click="copy(image.tags[0])">{{ $t("imageCopyRef") }}</DkMenuItem>
                <DkMenuItem icon="copy" class="image-page__copy-id" @click="copy(image.id)">{{ $t("imageCopyId") }}</DkMenuItem>
                <DkMenuItem v-if="repo && !pin?.core && $root.can('editor')" icon="thumbtack" class="image-page__pin" @click="setPin(!pin)">{{ pin ? $t("imageUnpinAction") : $t("imagePinAction") }}</DkMenuItem>
                <template v-if="image.users.length === 0 && $root.can('editor')">
                    <DkMenuDivider />
                    <DkMenuItem icon="trash" danger class="image-page__remove" @click="removing = true">{{ $t("removeImage") }}</DkMenuItem>
                </template>
            </DkMenu>
        </header>

        <p v-if="error" class="dk-panel dk-panel__empty">{{ error }}</p>
        <p v-else-if="!image" class="dk-panel dk-panel__empty">{{ $t("loading") }}</p>
        <template v-else>
            <PageTabs v-model="tab" :tabs="tabs" id-prefix="image" :aria-label="$t('imageSections')" />

            <!-- Overview: what needs attention, as cards, then the details -->
            <div v-if="tab === 'overview'" id="image-panel-overview" role="tabpanel" aria-labelledby="image-tab-overview" class="image-overview">
                <div class="image-cards">
                    <!-- Update -->
                    <StatusCard id="image-update" :title="$t('updUpdate')" :tone="image.update ? 'attn' : ''">
                        <template #chip><UpdateCell :info="image.updateInfo" compact class="image-upd-chip" /></template>
                        <template #action>
                            <UpdateMenu v-if="updateActions" variant="outline-neutral" :image="asInfo" :endpoint="endpoint" :name="title" :busy="!!pulling" @pull="pull" />
                            <DkButton v-else-if="image.tags.length > 0 && $root.can('editor')" id="image-update-check" size="sm" variant="outline-neutral" :loading="checkingUpdates" :disabled="checkingUpdates" @click="checkUpdates">{{ $t("imageCheck") }}</DkButton>
                        </template>
                        <div v-if="currentTag" class="image-big">
                            {{ currentTag }}<template v-if="image.updateInfo?.newerTag"> → <span class="image-big__new">{{ image.updateInfo.newerTag }}</span></template>
                        </div>
                        <p v-for="line in updateLines" :key="line" class="image-card__text">{{ line }}</p>
                        <UpdateCompare
                            v-if="canCompare"
                            v-model:open="compareOpen"
                            :endpoint="endpoint"
                            :image-id="image.id"
                            :current-tag="currentTag"
                            :check-key="compareKey"
                            @state="onCompare"
                        />
                        <p v-if="!image.updateInfo" class="image-card__text">{{ image.tags.length > 0 ? $t("imageUpdateNotChecked") : $t("imageUpdateNoTag") }}</p>
                        <VersionFinder v-if="floatingRef" :endpoint="endpoint" :image-id="image.id" :image-ref="floatingRef" />
                        <p v-if="image.updateInfo?.needsLogin" class="image-card__text"><router-link :to="registriesLink" class="image-page__link">{{ $t("registries") }} ›</router-link></p>
                        <p v-if="oci.releases" class="image-card__text"><a :href="oci.releases" target="_blank" rel="noopener noreferrer" class="image-page__link image-update__notes">{{ $t("imageReleaseNotes") }} ↗</a></p>
                        <template v-if="updatesCheckedAt || !image.updateInfo" #when>{{ updatesCheckedAt ? $t("imageCheckedAgo", [ ago(updatesCheckedAt) ]) : $t("updatesNotChecked") }}</template>
                        <template v-if="canCompare && compare?.result" #link><button type="button" class="image-update__compare" @click="compareOpen = true">{{ $t("updCompareLink") }} ›</button></template>
                    </StatusCard>

                    <!-- Vulnerabilities -->
                    <StatusCard v-if="!scansOn" id="image-vulns" :title="$t('vulnerabilities')" tone="off">
                        <template #chip><span class="image-chip image-chip--muted">{{ $t("imageFeatureOff") }}</span></template>
                        <p class="image-card__text">{{ $t("imageScansOffCard") }}</p>
                        <template #link><router-link :to="settingsLink">{{ $t("imageTurnOnInSettings") }} ›</router-link></template>
                    </StatusCard>
                    <StatusCard v-else id="image-vulns" :title="$t('vulnerabilities')" :tone="scan && scan.counts.critical > 0 ? 'bad' : ''">
                        <template #chip>
                            <span v-if="scanning" class="image-chip image-chip--muted">{{ $t("scanScanning") }}</span>
                            <span v-else-if="!scan" class="image-chip image-chip--muted">{{ $t("scanNotScanned") }}</span>
                            <span v-else-if="scan.counts.critical > 0" class="image-chip image-chip--bad">{{ $t("imageCriticalCount", [ scan.counts.critical ]) }}</span>
                            <span v-else-if="total(scan.counts) === 0" class="image-chip image-chip--good"><font-awesome-icon icon="check" aria-hidden="true" /> {{ $t("imageNoFindings") }}</span>
                            <span v-else class="image-chip image-chip--good"><font-awesome-icon icon="check" aria-hidden="true" /> {{ $t("imageNoCritical") }}</span>
                        </template>
                        <template #action>
                            <DkButton v-if="$root.can('editor')" id="image-scan" size="sm" variant="outline-neutral" icon="shield-halved" :loading="scanning" :disabled="scanning" :title="scan ? $t('scanAgain') : $t('scanImage')" @click="scanNow">
                                {{ $t("imageScanAction") }}
                            </DkButton>
                        </template>
                        <template v-if="scan">
                            <div class="sev-tiles">
                                <div v-for="sev in SEVERITIES" :key="sev" class="sev-tile" :class="[ `sev-tile--${sev}`, { 'sev-tile--zero': scan.counts[sev] === 0 } ]">
                                    <b>{{ scan.counts[sev] }}</b><span :title="$t(`severity_${sev}`)">{{ sev === "unknown" ? "?" : $t(`severity_${sev}`) }}</span>
                                </div>
                            </div>
                            <p class="image-card__text">{{ $t("scanFixableCount", [ scan.fixable ]) }}</p>
                        </template>
                        <p v-else class="image-card__text">{{ scanError ? $t("imageScanFailed", [ scanError ]) : $t("imageScanHint") }}</p>
                        <template v-if="scan" #when>{{ $t("scanScannedAgo", [ ago(scan.scannedAt) ]) }}</template>
                        <template v-if="scan" #link><button type="button" class="image-vulns__all" @click="tab = 'vulns'">{{ $t("imageAllFindings") }} ›</button></template>
                    </StatusCard>

                    <!-- Signature and build provenance -->
                    <StatusCard v-if="!sigOn" id="image-origin" :title="$t('imageOrigin')" tone="off">
                        <template #chip><span class="image-chip image-chip--muted">{{ $t("imageFeatureOff") }}</span></template>
                        <p class="image-card__text">{{ $t("imageSigOffCard") }}</p>
                        <template #link><router-link :to="sigSettingsLink">{{ $t("imageTurnOnInSettings") }} ›</router-link></template>
                    </StatusCard>
                    <StatusCard v-else id="image-origin" :title="$t('imageOrigin')" :tone="sigBad ? 'bad' : ''">
                        <template #chip>
                            <SignatureBadge v-if="signature || sigChecking" :signature="signature" :checking="sigChecking" class="image-page__sig" />
                            <span v-else class="image-chip image-chip--muted">{{ $t("updNotChecked") }}</span>
                        </template>
                        <template #action>
                            <DkButton v-if="$root.can('editor')" id="image-sig-check" size="sm" variant="outline-neutral" icon="certificate" :loading="sigChecking" :disabled="sigChecking" @click="checkSignature">
                                {{ $t("imageCheck") }}
                            </DkButton>
                        </template>
                        <dl v-if="signature" class="image-card__dl">
                            <div v-if="prov?.repository">
                                <dt>{{ $t("provBuiltFrom") }}</dt>
                                <dd class="image-page__mono">{{ shortRepo(prov.repository) }}<template v-if="prov.ref"> @ {{ prov.ref }}</template></dd>
                            </div>
                            <div v-if="signature.signer">
                                <dt>{{ $t("sigSigner") }}</dt>
                                <dd class="image-page__mono">{{ signature.signer === "key" ? $t("sigSignerKey") : signature.signer }}</dd>
                            </div>
                            <div v-if="!prov?.repository && !signature.signer">
                                <dd class="image-card__text">{{ sigExplain }}</dd>
                            </div>
                        </dl>
                        <p v-else class="image-card__text">{{ $t("sigNotCheckedYet") }}</p>
                        <template v-if="signature" #when>{{ $t("imageCheckedAgo", [ ago(signature.checkedAt) ]) }}</template>
                        <template v-if="signature" #link><button type="button" class="image-origin__details" @click="tab = 'origin'">{{ $t("details") }} ›</button></template>
                    </StatusCard>

                    <!-- Used by -->
                    <StatusCard id="image-users" :title="$t('imageUsedBy')">
                        <template #chip>
                            <span class="image-chip" :class="image.users.length > 0 ? 'image-chip--good' : 'image-chip--muted'">
                                {{ image.users.length === 0 ? $t("imageUnused") : $t("imageContainerCount", [ image.users.length ], image.users.length) }}
                            </span>
                        </template>
                        <p v-if="image.users.length === 0" class="image-card__text">{{ $t("imageNoContainers") }}</p>
                        <ul v-else class="image-users">
                            <li v-for="u in image.users" :key="u.container">
                                <span class="image-page__state" :class="{ 'image-page__state--on': u.running }">{{ u.container }}</span>
                                <router-link v-if="u.project" :to="stackLink(u.project, endpoint)" class="image-page__link image-users__stack">
                                    <font-awesome-icon icon="layer-group" aria-hidden="true" /> {{ u.project }}
                                </router-link>
                            </li>
                        </ul>
                        <template v-if="image.users.length > 0" #when>{{ $t("imageRunningOf", [ running, image.users.length ]) }}</template>
                    </StatusCard>
                </div>

                <div class="image-split">
                    <!-- Versions and packages, in the column of the update card -->
                    <div class="image-side">
                        <!-- Other versions of the repository -->
                        <StatusCard v-if="repo" id="image-versions" :title="$t('imageVersionsOf', [ repo.split('/').pop() ])">
                            <template #chip><span class="image-chip image-chip--muted">{{ $t("imageLocalCount", [ repoImages.length ], repoImages.length) }}</span></template>
                            <ul class="image-versions">
                                <li v-if="image.updateInfo?.newerTag && !localTags.has(image.updateInfo.newerTag)" class="image-versions__row">
                                    <span class="image-versions__tag">{{ image.updateInfo.newerTag }}</span>
                                    <span class="image-chip image-chip--new">{{ $t("imageVersionNew") }}</span>
                                    <span class="image-versions__meta">{{ $t("imageVersionRegistry") }}</span>
                                </li>
                                <li v-for="other in repoImages" :key="other.id" class="image-versions__row" :class="{ 'image-versions__row--this': other.id === image.id }">
                                    <router-link v-if="other.id !== image.id" :to="imageLink(other.id, endpoint)" class="image-versions__tag image-page__link">{{ repoTags(other) }}</router-link>
                                    <span v-else class="image-versions__tag">{{ repoTags(other) }}</span>
                                    <span v-if="other.id === image.id" class="image-chip image-chip--this">{{ $t("imageVersionThis") }}</span>
                                    <span v-else-if="other.users.length === 0" class="image-chip image-chip--muted">{{ $t("imageUnused") }}</span>
                                    <span class="image-versions__meta">{{ formatBytes(other.sizeBytes) }}</span>
                                </li>
                            </ul>
                        </StatusCard>

                        <!-- Packages -->
                        <StatusCard v-if="scansOn" id="image-packages" :title="$t('sbomPackages')">
                            <template #chip><span v-if="fullScan" class="image-chip image-chip--muted">{{ fullScan.packages }}</span></template>
                            <template v-if="scan" #action><SbomMenu :endpoint="endpoint" :image-id="image.id" /></template>
                            <p class="image-card__text">{{ scan ? packageSummary : $t("imagePackagesNeedScan") }}</p>
                            <template v-if="scan" #when>{{ $t("imageSbomFormats") }}</template>
                            <template v-if="scan" #link><button type="button" class="image-packages__all" @click="tab = 'packages'">{{ $t("sbomPackages") }} ›</button></template>
                        </StatusCard>
                    </div>

                    <!-- Details -->
                    <section class="dk-panel image-details" aria-labelledby="image-facts-title">
                        <header class="dk-panel__head">
                            <h2 id="image-facts-title" class="dk-panel__title">{{ $t("details") }}</h2>
                            <a v-if="oci.source" :href="oci.source" target="_blank" rel="noopener noreferrer" class="dk-panel__hint image-page__link image-details__source">{{ oci.source.replace(/^https?:\/\//, "") }} ↗</a>
                        </header>
                        <div class="dk-panel__body">
                            <p v-if="oci.description" class="image-details__desc">{{ oci.description }}</p>
                            <dl class="image-facts">
                                <div v-if="oci.version">
                                    <dt>{{ $t("imageVersion") }}</dt>
                                    <dd>{{ oci.version }}</dd>
                                </div>
                                <div v-if="oci.license">
                                    <dt>{{ $t("imageLicense") }}</dt>
                                    <dd>{{ oci.license }}</dd>
                                </div>
                                <div v-if="oci.base">
                                    <dt>{{ $t("imageBase") }}</dt>
                                    <dd class="image-page__mono">{{ oci.base }}</dd>
                                </div>
                                <div v-if="oci.revision">
                                    <dt>{{ $t("provCommit") }}</dt>
                                    <dd class="image-page__mono">
                                        <a v-if="commitUrl(oci.source, oci.revision)" :href="commitUrl(oci.source, oci.revision)" target="_blank" rel="noopener noreferrer" class="image-page__link">{{ oci.revision.slice(0, 12) }}</a>
                                        <template v-else>{{ oci.revision.slice(0, 12) }}</template>
                                    </dd>
                                </div>
                                <div>
                                    <dt>{{ $t("created") }}</dt>
                                    <dd v-if="image.createdAt">{{ localDateTime(image.createdAt) }}</dd>
                                    <dd v-else :title="$t('createdUnknown')">–</dd>
                                </div>
                                <div>
                                    <dt>{{ $t("imagePlatform") }}</dt>
                                    <dd>{{ platform || "–" }}</dd>
                                </div>
                                <div>
                                    <dt>{{ $t("imageSize") }}</dt>
                                    <dd>{{ formatBytes(image.sizeBytes) }}</dd>
                                </div>
                                <div>
                                    <dt>{{ $t("imageFileLayers") }}</dt>
                                    <dd>{{ image.layerCount }}</dd>
                                </div>
                                <div class="image-facts__wide">
                                    <dt>{{ $t("imageId") }}</dt>
                                    <dd class="image-page__mono image-facts__id">
                                        <code class="image-page__code">{{ image.id }}</code>
                                        <button type="button" class="image-facts__copy" :title="$t('copy')" :aria-label="$t('copy')" @click="copy(image.id)"><font-awesome-icon icon="copy" aria-hidden="true" /></button>
                                    </dd>
                                </div>
                            </dl>
                        </div>
                        <details class="image-fold image-fold--tech">
                            <summary>{{ $t("imageTechnical") }}</summary>
                            <dl class="image-facts">
                                <div v-if="image.digests.length > 0" class="image-facts__wide">
                                    <dt>{{ $t("imageDigests") }}</dt>
                                    <dd class="image-facts__list">
                                        <code v-for="d in image.digests" :key="d" class="image-page__code image-page__code--small">{{ d }}</code>
                                    </dd>
                                </div>
                                <div class="image-facts__wide">
                                    <dt>{{ $t("imageCommand") }}</dt>
                                    <dd><code class="image-page__code">{{ command || "–" }}</code></dd>
                                </div>
                                <div>
                                    <dt>{{ $t("imageWorkingDir") }}</dt>
                                    <dd class="image-page__mono">{{ image.workingDir || "/" }}</dd>
                                </div>
                                <div>
                                    <dt>{{ $t("imageUser") }}</dt>
                                    <dd class="image-page__mono">{{ image.user || "root" }}</dd>
                                </div>
                                <div>
                                    <dt>{{ $t("imagePorts") }}</dt>
                                    <dd class="image-facts__list">
                                        <code v-for="port in image.ports" :key="port" class="image-page__code">{{ port }}</code>
                                        <template v-if="image.ports.length === 0">–</template>
                                    </dd>
                                </div>
                                <div>
                                    <dt>{{ $t("volumes") }}</dt>
                                    <dd class="image-facts__list">
                                        <code v-for="v in image.volumes" :key="v" class="image-page__code">{{ v }}</code>
                                        <template v-if="image.volumes.length === 0">–</template>
                                    </dd>
                                </div>
                                <div v-if="image.author" class="image-facts__wide">
                                    <dt>{{ $t("imageAuthor") }}</dt>
                                    <dd>{{ image.author }}</dd>
                                </div>
                            </dl>
                        </details>
                        <details v-if="image.env.length > 0 || labels.length > 0" class="image-fold image-fold--env">
                            <summary>{{ $t("imageEnvLabels") }} <span class="dk-panel__count">{{ image.env.length }} + {{ labels.length }}</span></summary>
                            <dl class="image-facts">
                                <div v-if="image.env.length > 0" class="image-facts__wide">
                                    <dt>{{ $t("imageEnv") }}</dt>
                                    <dd>
                                        <ul class="image-kv">
                                            <li v-for="e in image.env" :key="e"><span class="image-kv__key">{{ e.split("=")[0] }}</span>=<span class="image-kv__value">{{ e.slice(e.indexOf("=") + 1) }}</span></li>
                                        </ul>
                                    </dd>
                                </div>
                                <div v-if="labels.length > 0" class="image-facts__wide">
                                    <dt>{{ $t("imageLabels") }}</dt>
                                    <dd>
                                        <ul class="image-kv">
                                            <li v-for="[ k, v ] in shownLabels" :key="k"><span class="image-kv__key">{{ k }}</span>=<span class="image-kv__value">{{ v }}</span></li>
                                        </ul>
                                        <button v-if="labels.length > shownLabels.length" type="button" class="image-page__more" @click="allLabels = true">{{ $t("scanShowMore", [ labels.length - shownLabels.length ]) }}</button>
                                    </dd>
                                </div>
                            </dl>
                        </details>
                    </section>
                </div>
            </div>

            <!-- Signature and build provenance, in full -->
            <section v-else-if="tab === 'origin'" id="image-panel-origin" role="tabpanel" aria-labelledby="image-tab-origin" class="dk-panel image-sig">
                <header class="dk-panel__head">
                    <h2 id="image-sig-title" class="dk-panel__title">{{ $t("signature") }}</h2>
                    <DkButton v-if="$root.can('editor')" id="image-sig-check" size="sm" variant="outline-neutral" icon="certificate" :loading="sigChecking" :disabled="sigChecking" class="image-sig__check" @click="checkSignature">
                        {{ signature ? $t("sigCheckAgain") : $t("sigCheckNow") }}
                    </DkButton>
                </header>
                <p v-if="!signature && !sigChecking" class="dk-panel__empty">{{ $t("sigNotCheckedYet") }}</p>
                <dl v-else-if="signature" class="image-facts">
                    <div class="image-facts__wide">
                        <dt>{{ $t("sigState") }}</dt>
                        <dd class="image-sig__state">
                            <SignatureBadge :signature="signature" :checking="sigChecking" raw />
                            <span class="image-sig__explain">{{ sigExplain }}</span>
                        </dd>
                    </div>
                    <div v-if="signature.signer" class="image-facts__wide">
                        <dt>{{ $t("sigSigner") }}</dt>
                        <dd class="image-page__mono image-sig__signer">{{ signature.signer === "key" ? $t("sigSignerKey") : signature.signer }}</dd>
                    </div>
                    <div v-if="signature.issuer">
                        <dt>{{ $t("sigRuleIssuer") }}</dt>
                        <dd class="image-page__mono">{{ signature.issuer }}</dd>
                    </div>
                    <div>
                        <dt>{{ $t("sigRule") }}</dt>
                        <dd>
                            <code v-if="signature.rule" class="image-page__code">{{ signature.rule }}</code>
                            <template v-else>{{ $t("sigRuleNone") }}</template>
                            <router-link :to="sigSettingsLink" class="image-page__link image-sig__rules">{{ $t("sigManageRules") }}</router-link>
                        </dd>
                    </div>
                    <div v-if="signature.format">
                        <dt>{{ $t("sigFormat") }}</dt>
                        <dd>{{ $t(`sigFormat_${signature.format}`) }}</dd>
                    </div>
                    <div v-if="signature.message" class="image-facts__wide">
                        <dt>{{ signature.status === "error" ? $t("sigError") : $t("sigReason") }}</dt>
                        <dd class="image-sig__message">{{ signature.message }}</dd>
                    </div>
                    <div v-if="signature.digest" class="image-facts__wide">
                        <dt>{{ $t("sigDigest") }}</dt>
                        <dd><code class="image-page__code image-page__code--small">{{ signature.digest }}</code></dd>
                    </div>
                    <div>
                        <dt>{{ $t("sigCheckedAt") }}</dt>
                        <dd :title="localDateTime(signature.checkedAt)">{{ $t("timeAgo", [ shortDuration(Date.now() - new Date(signature.checkedAt).getTime()) ]) }}</dd>
                    </div>
                    <template v-if="prov">
                        <div class="image-facts__wide image-prov">
                            <dt>{{ $t("provTitle") }}</dt>
                            <dd class="image-sig__state">
                                <span class="image-prov__state" :class="`image-prov__state--${prov.status}`">
                                    <font-awesome-icon :icon="PROV_ICON[prov.status]" aria-hidden="true" /> {{ $t(`provStatus_${prov.status}`) }}
                                </span>
                                <span class="image-sig__explain">{{ $t(`provExplain_${prov.status}`) }}</span>
                            </dd>
                        </div>
                        <div v-if="prov.repository" class="image-facts__wide">
                            <dt>{{ $t("provBuiltFrom") }}</dt>
                            <dd class="image-page__mono image-prov__repo">
                                <a v-if="safeUrl(prov.repository)" :href="prov.repository" target="_blank" rel="noopener noreferrer" class="image-page__link">{{ prov.repository }}</a>
                                <template v-else>{{ prov.repository }}</template>
                                <template v-if="prov.workflow"> · {{ prov.workflow }}</template>
                            </dd>
                        </div>
                        <div v-if="prov.ref">
                            <dt>{{ $t("provRef") }}</dt>
                            <dd class="image-page__mono">{{ prov.ref }}</dd>
                        </div>
                        <div v-if="prov.commit">
                            <dt>{{ $t("provCommit") }}</dt>
                            <dd class="image-page__mono image-prov__commit">
                                <a v-if="commitUrl(prov.repository, prov.commit)" :href="commitUrl(prov.repository, prov.commit)" target="_blank" rel="noopener noreferrer" class="image-page__link">{{ prov.commit.slice(0, 12) }}</a>
                                <template v-else>{{ prov.commit.slice(0, 12) }}</template>
                            </dd>
                        </div>
                        <div v-if="safeUrl(prov.runUrl)">
                            <dt>{{ $t("provRun") }}</dt>
                            <dd><a :href="prov.runUrl" target="_blank" rel="noopener noreferrer" class="image-page__link image-prov__run">{{ $t("provRunOpen") }}</a></dd>
                        </div>
                        <div v-if="prov.message" class="image-facts__wide">
                            <dt>{{ prov.status === "error" ? $t("sigError") : $t("sigReason") }}</dt>
                            <dd class="image-sig__message">{{ prov.message }}</dd>
                        </div>
                    </template>
                </dl>
            </section>

            <!-- Layers -->
            <section v-else-if="tab === 'layers'" id="image-panel-layers" role="tabpanel" aria-labelledby="image-tab-layers" class="dk-panel">
                <header class="dk-panel__head image-layers__head">
                    <h2 class="dk-panel__title">{{ $t("imageLayers") }} <span class="dk-panel__count">{{ shownLayers.length }}</span></h2>
                    <label class="form-check image-layers__toggle">
                        <input v-model="filesOnly" type="checkbox" class="form-check-input">
                        <span class="form-check-label">{{ $t("imageLayersWithFiles") }}</span>
                    </label>
                </header>
                <p v-if="image.layers.length > 0" class="image-layers__hint">
                    <font-awesome-icon icon="info-circle" aria-hidden="true" /> {{ $t("imageLayersSizeHint") }}
                </p>
                <p v-if="image.layers.length === 0" class="dk-panel__empty">{{ $t("imageNoHistory") }}</p>
                <ol v-else class="image-layers">
                    <li
                        v-for="layer in shownLayers"
                        :key="layer.index"
                        :data-layer="layer.index"
                        :tabindex="highlight === layer.index ? -1 : undefined"
                        class="image-layer"
                        :class="{ 'image-layer--empty': layer.sizeBytes === 0, 'image-layer--highlight': highlight === layer.index }"
                    >
                        <span class="image-layer__index">{{ layer.index }}</span>
                        <div class="image-layer__main">
                            <code class="image-layer__step" :class="{ 'image-layer__step--open': openLayers.has(layer.index) }" @click="toggleLayer(layer.index)">{{ layer.createdBy || $t("imageLayerUnknown") }}</code>
                            <span class="image-layer__meta">
                                <template v-if="layer.createdAt">{{ $t("timeAgo", [ shortDuration(Date.now() - new Date(layer.createdAt).getTime()) ]) }}</template>
                                <template v-if="layer.comment"> · {{ layer.comment }}</template>
                            </span>
                            <button v-if="layer.diffId && layerFindings.get(layer.diffId)" type="button" class="image-layer__vulns" @click="showLayerFindings(layer.diffId)">
                                <VulnBadges :counts="layerFindings.get(layer.diffId)!.counts" compact />
                                <span>{{ $t("imageLayerFindings", [ layerFindings.get(layer.diffId)!.total ], layerFindings.get(layer.diffId)!.total) }}</span>
                                <span class="image-layer__sources">{{ layerFindings.get(layer.diffId)!.sources.join(", ") }}</span>
                            </button>
                        </div>
                        <div class="image-layer__size">
                            <span>{{ layer.sizeBytes > 0 ? formatBytes(layer.sizeBytes) : "0 B" }}</span>
                            <span class="image-layer__bar" aria-hidden="true"><span :style="{ width: `${barWidth(layer.sizeBytes)}%` }" /></span>
                        </div>
                    </li>
                </ol>
            </section>

            <!-- Vulnerabilities and packages need a scan -->
            <section v-else-if="!scan" :id="`image-panel-${tab}`" role="tabpanel" :aria-labelledby="`image-tab-${tab}`" class="dk-panel image-noscan">
                <font-awesome-icon icon="shield-halved" class="image-noscan__icon" aria-hidden="true" />
                <template v-if="!scansOn">
                    <p>{{ $t("imageScansOff") }}</p>
                    <router-link :to="settingsLink" class="btn btn-sm btn-primary">{{ $t("securityTurnOn") }}</router-link>
                </template>
                <template v-else-if="scanning">
                    <p>{{ $t("scanScanning") }}</p>
                </template>
                <template v-else>
                    <p>{{ scanError ? $t("imageScanFailed", [ scanError ]) : $t("scanNotScanned") }}</p>
                    <DkButton v-if="$root.can('editor')" id="image-scan" size="sm" variant="primary" icon="shield-halved" @click="scanNow">{{ $t("imageScanNow") }}</DkButton>
                </template>
            </section>

            <section v-else-if="tab === 'vulns'" id="image-panel-vulns" role="tabpanel" aria-labelledby="image-tab-vulns" class="dk-panel image-scan">
                <div class="image-scan__summary">
                    <VulnBadges :counts="fullScan?.counts ?? scan.counts" />
                    <span class="image-scan__meta">
                        {{ $t("scanScannedAgo", [ ago(scan.scannedAt) ]) }}
                        <template v-if="fullScan?.trivyVersion"> · Trivy {{ fullScan.trivyVersion }}</template>
                        · {{ $t("scanFixableCount", [ scan.fixable ]) }}
                    </span>
                    <router-link :to="{ path: '/security', query: endpoint ? { host: endpoint } : {} }" class="image-page__link image-scan__link">{{ $t("securityOpen") }}</router-link>
                    <DkButton v-if="$root.can('editor')" id="image-scan" size="sm" variant="outline-neutral" icon="shield-halved" :loading="scanning" :disabled="scanning" @click="scanNow">{{ $t("scanAgain") }}</DkButton>
                </div>
                <p v-if="!fullScan" class="dk-panel__empty">{{ $t("loading") }}</p>
                <ScanFindings v-else v-model:layer="layerFilter" :scan="fullScan" :layers="numberedLayers" fill @open-layer="openLayer" />
            </section>

            <section v-else id="image-panel-packages" role="tabpanel" aria-labelledby="image-tab-packages" class="dk-panel image-scan">
                <div class="image-scan__summary">
                    <span class="image-scan__meta">{{ $t("imageSbomHint") }}</span>
                    <SbomMenu :endpoint="endpoint" :image-id="image.id" />
                </div>
                <p v-if="!fullScan" class="dk-panel__empty">{{ $t("loading") }}</p>
                <ScanPackages v-else :endpoint="endpoint" :image-id="image.id" :count="fullScan.packages" :scanned-at="fullScan.scannedAt" fill />
            </section>
        </template>

        <!-- Remove this image -->
        <DkModal
            :model-value="removing"
            :title="$t('removeImage')"
            :ok-title="$t('removeImage')"
            ok-variant="danger"
            keep-open-on-ok
            :busy="removeBusy"
            @update:model-value="removing = $event"
            @ok="removeImage"
        >
            <p class="mb-2"><strong class="image-page__mono">{{ title }}</strong></p>
            <p v-if="image && image.tags.length > 1" class="mb-2">{{ $t("removeImageTags", [ image.tags.length ]) }}</p>
            <p class="mb-0">{{ $t("removeImageMsg", [ formatBytes(image?.sizeBytes ?? 0) ]) }}</p>
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * One image. The overview shows what needs attention as cards, each with
 * its one action (update, scan, signature check) and when it was last
 * checked, then the details. Further tabs: signature and build provenance,
 * layers (docker image history), and, once scanned, vulnerabilities and
 * packages with the SBOM download.
 */
import { handleBlocked } from "../components/enforcement/enforcement";
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import DkButton from "../components/ui/DkButton.vue";
import DkMenu from "../components/ui/DkMenu.vue";
import DkMenuDivider from "../components/ui/DkMenuDivider.vue";
import DkMenuItem from "../components/ui/DkMenuItem.vue";
import DkModal from "../components/ui/DkModal.vue";
import StatusCard from "../components/images/StatusCard.vue";
import UpdateMenu from "../components/images/UpdateMenu.vue";
import UpdateCompare from "../components/images/UpdateCompare.vue";
import VersionFinder from "../components/images/VersionFinder.vue";
import PageTabs from "../components/PageTabs.vue";
import { hostFromRoute } from "../components/HostPicker.vue";
import VulnBadges from "../components/scans/VulnBadges.vue";
import SignatureBadge from "../components/signatures/SignatureBadge.vue";
import UpdateCell from "../components/images/UpdateCell.vue";
import type { ImageSignature, SignatureCheckStatus } from "../components/signatures/signatures";
import { commitUrl, safeUrl, signatureKey } from "../components/signatures/signatures";
import ScanFindings from "../components/scans/ScanFindings.vue";
import ScanPackages from "../components/scans/ScanPackages.vue";
import SbomMenu from "../components/scans/SbomMenu.vue";
import { SEVERITIES, findingSource } from "../components/scans/scans";
import type { ImageScan, ScanCounts, ScanStatus, ScanSummary } from "../components/scans/scans";
import { imageLink, isVersionTag, ociInfo, repoOf, shortId, tagOf, updateDetail } from "../components/images/images";
import type { ImagePin } from "../components/settings/jobs";
import type { CompareState, ImageDetails, ImageInfo } from "../components/images/images";
import { ago, stackLink } from "../components/volumes/volumes";
import { formatBytes, localDateTime, shortDuration } from "../components/stack/stackDetails";

type Tab = "overview" | "origin" | "layers" | "vulns" | "packages";
const TABS: Tab[] = [ "overview", "origin", "layers", "vulns", "packages" ];

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const endpoint = computed(() => hostFromRoute(route.query.host));
const id = computed(() => String(route.params.id ?? ""));
const listLink = computed(() => ({ path: "/images",
    query: endpoint.value ? { host: endpoint.value } : {} }));
const settingsLink = computed(() => ({ path: "/settings/scans",
    query: endpoint.value ? { host: endpoint.value } : {} }));
const registriesLink = computed(() => ({ path: "/settings/registries",
    query: endpoint.value ? { host: endpoint.value } : {} }));

const image = ref<ImageDetails | null>(null);
const scan = ref<ScanSummary | null>(null);
const signature = ref<ImageSignature | null>(null);
const sigStatus = ref<SignatureCheckStatus | null>(null);
const fullScan = ref<ImageScan | null>(null);
const status = ref<ScanStatus | null>(null);
const error = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;

const scansOn = computed(() => status.value?.settings.enabled === true);
const scanning = computed(() => !!image.value && (status.value?.scanning === image.value.id || !!status.value?.queued.includes(image.value.id)));
const sigOn = computed(() => sigStatus.value?.settings.enabled === true);
const sigChecking = computed(() => !!image.value && (sigStatus.value?.checking === image.value.id || !!sigStatus.value?.queued.includes(image.value.id)));
const sigSettingsLink = computed(() => ({ path: "/settings/signatures",
    query: endpoint.value ? { host: endpoint.value } : {} }));
const scanError = computed(() => image.value ? status.value?.errors[image.value.id] ?? "" : "");

/** Load the image; again every few seconds while it is scanned */
function load() {
    clearTimeout(timer);
    const key = `${endpoint.value} ${id.value}`;
    root.emitAgent(endpoint.value, "imageDetails", id.value, (res: { ok: boolean; msg?: string; image?: ImageDetails; scan?: ScanSummary | null; scanStatus?: ScanStatus | null; signature?: ImageSignature | null; signatureStatus?: SignatureCheckStatus | null }) => {
        if (key !== `${endpoint.value} ${id.value}`) {
            return;
        }
        if (!res.ok || !res.image) {
            error.value = res.msg === "imageNotFound" ? t("imageNotFound") : res.msg ?? t("loadFailed");
            return;
        }
        error.value = "";
        const scannedBefore = scan.value?.scannedAt;
        image.value = res.image;
        scan.value = res.scan ?? null;
        status.value = res.scanStatus ?? null;
        signature.value = res.signature ?? null;
        sigStatus.value = res.signatureStatus ?? null;
        if (scan.value && (scan.value.scannedAt !== scannedBefore || !fullScan.value)) {
            loadScan();
        }
        if (!scan.value) {
            fullScan.value = null;
        }
        if (scanning.value || sigChecking.value) {
            timer = setTimeout(load, 3000);
        }
    });
    loadList();
    loadPins();
}

/** Images the cleanup never removes (Settings → Scheduled jobs) */
const pins = ref<ImagePin[]>([]);
/** This image's pin, matched by repository as the server spells it */
const pin = computed(() => {
    const name = repo.value.replace(/^(index\.)?docker\.io\//, "").replace(/^library\//, "");
    return name ? pins.value.find(item => item.repo === name) ?? null : null;
});

/** Load the pins of the host */
function loadPins() {
    const key = endpoint.value;
    root.emitAgent(key, "imagePins", (res: { ok: boolean; pins?: ImagePin[] }) => {
        if (key === endpoint.value && res.ok) {
            pins.value = res.pins ?? [];
        }
    });
}

/**
 * Pin or unpin this image's repository
 * @param pinned Pin or unpin
 */
function setPin(pinned: boolean) {
    root.emitAgent(endpoint.value, "setImagePin", repo.value, pinned, (res: { ok: boolean; pins?: ImagePin[]; msg?: string }) => {
        if (res.ok) {
            pins.value = res.pins ?? [];
        } else {
            root.toastRes(res);
        }
    });
}

/** The host's other images, for the versions of this repository, and when updates were checked */
const hostImages = ref<ImageInfo[]>([]);
const updatesCheckedAt = ref<string | null>(null);
function loadList() {
    const key = endpoint.value;
    root.emitAgent(key, "imageList", (res: { ok: boolean; images?: ImageInfo[]; checkedAt?: string | null }) => {
        if (res.ok && key === endpoint.value) {
            hostImages.value = res.images ?? [];
            updatesCheckedAt.value = res.checkedAt ?? null;
        }
    });
}

/** Load the findings of the stored scan */
function loadScan() {
    root.emitAgent(endpoint.value, "imageScan", image.value?.id, (res: { ok: boolean; scan?: ImageScan | null }) => {
        if (res.ok) {
            fullScan.value = res.scan ?? null;
        }
    });
}

watch([ endpoint, id ], () => {
    image.value = null;
    hostImages.value = [];
    scan.value = null;
    fullScan.value = null;
    error.value = "";
    load();
}, { immediate: true });
onBeforeUnmount(() => {
    clearTimeout(timer);
    root.pageCrumb = "";
});

/** Queue this image for a scan */
function scanNow() {
    if (!image.value) {
        return;
    }
    root.emitAgent(endpoint.value, "scanImages", [ image.value.id ], (res: { ok: boolean; msg?: string; msgi18n?: boolean; status?: ScanStatus }) => {
        if (res.ok && res.status) {
            status.value = res.status;
            timer = setTimeout(load, 1500);
        } else {
            root.toastRes(res);
        }
    });
}

/** Check this image's signature now */
function checkSignature() {
    if (!image.value) {
        return;
    }
    root.emitAgent(endpoint.value, "checkSignatures", [ image.value.id ], (res: { ok: boolean; msg?: string; msgi18n?: boolean; status?: SignatureCheckStatus }) => {
        if (res.ok && res.status) {
            sigStatus.value = res.status;
            clearTimeout(timer);
            timer = setTimeout(load, 1000);
        } else {
            root.toastRes(res);
        }
    });
}

/** What the signature state means for this image, in a sentence */
/** Build provenance from the signature check */
const prov = computed(() => signature.value?.provenance ?? null);
const PROV_ICON = {
    verified: "check-circle",
    present: "circle-info",
    unchecked: "circle-info",
    invalid: "times-circle",
    error: "triangle-exclamation",
};

const sigExplain = computed(() => {
    const sig = signature.value;
    if (!sig) {
        return "";
    }
    switch (sig.status) {
        case "verified": return t("sigExplain_verified");
        case "signed": return t("sigExplain_signed");
        case "invalid": return t("sigExplain_invalid");
        case "unsigned":
            if (signatureKey(sig) === "attested") {
                return t("sigExplain_attested");
            }
            return sig.rule ? t("sigExplain_rule") : t("sigExplain_unsigned");
        case "local": return t("sigExplain_local");
        default: return t("sigExplain_error");
    }
});

// Header
const title = computed(() => image.value?.tags[0] ?? (image.value ? shortId(image.value.id) : shortId(id.value)));
watch(title, value => {
    // nginx:alpine for localhost:5055/nginx:alpine: short, but still says what it is
    root.pageCrumb = image.value ? (image.value.tags.length > 0 ? `${repoOf(value).split("/").pop()}:${tagOf(value)}` : value) : "";
}, { immediate: true });
/** The repository of its first tag; "" for an image without tags */
const repo = computed(() => image.value?.tags[0] ? repoOf(image.value.tags[0]) : "");
/** Its tags: only the tag for those of its repository, the whole name for others */
const tagLabels = computed(() => (image.value?.tags ?? []).map(tag => repoOf(tag) === repo.value ? tagOf(tag) : tag));
const currentTag = computed(() => image.value?.updateInfo ? tagOf(image.value.updateInfo.ref) : image.value?.tags[0] ? tagOf(image.value.tags[0]) : "");
const oci = computed(() => ociInfo(image.value?.labels ?? {}));
/** A floating tag (latest, stable) this image was pulled as, to pin to its version; "" when it has a version tag */
const floatingRef = computed(() => {
    const ref = image.value?.updateInfo?.ref ?? image.value?.tags[0] ?? "";
    return ref && !isVersionTag(tagOf(ref)) && image.value?.digests.length ? ref : "";
});

// Update card
const asInfo = computed<ImageInfo>(() => ({
    id: image.value?.id ?? "",
    tags: image.value?.tags ?? [],
    repository: repo.value,
    sizeBytes: image.value?.sizeBytes ?? 0,
    createdAt: image.value?.createdAt ?? "",
    users: image.value?.users ?? [],
    dangling: (image.value?.tags.length ?? 0) === 0,
    update: image.value?.update ?? false,
    updateInfo: image.value?.updateInfo ?? null,
}));
/** Something can be pulled or switched to */
const updateActions = computed(() => {
    const info = image.value?.updateInfo;
    return !!info && (info.status === "update" || !!info.newerTag || !!info.newerMajor);
});
const updateLines = computed(() => image.value?.updateInfo ? updateDetail(image.value.updateInfo, t) : []);
const checkingUpdates = ref(false);

/** Ask the registries now */
function checkUpdates() {
    checkingUpdates.value = true;
    root.emitAgent(endpoint.value, "checkImageUpdates", (res: { ok: boolean; msg?: string }) => {
        checkingUpdates.value = false;
        if (!res.ok) {
            root.toastRes(res);
        }
        load();
    });
}

/** The image being pulled */
const pulling = ref<string | null>(null);

/**
 * Pull an image (this tag again, a new image for it, or a newer version)
 * @param ref repo:tag
 */
function pull(ref: string, force = false) {
    pulling.value = ref;
    root.toastSuccess(t("updPulling", [ ref ]));
    root.emitAgent(endpoint.value, "pullImage", ref, { force }, (res: { ok: boolean; msg?: string; msgi18n?: boolean }) => {
        pulling.value = null;
        // Enforcement kept the old image: the dialog offers to use the new one anyway
        if (handleBlocked(res, "pull", () => pull(ref, true))) {
            load();
            return;
        }
        root.toastRes(res.ok ? { ...res,
            msg: t("imagePulled", [ ref ]),
            msgi18n: false } : res);
        load();
    });
}

// Versions: the host's images of the same repository, newest first
const repoImages = computed(() => repo.value ? hostImages.value.filter(other => other.tags.some(tag => repoOf(tag) === repo.value))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : []);
const localTags = computed(() => new Set(repoImages.value.flatMap(other => other.tags.filter(tag => repoOf(tag) === repo.value).map(tagOf))));
const repoTags = (other: ImageInfo) => other.tags.filter(tag => repoOf(tag) === repo.value).map(tagOf).join(", ");
/** A source URL without https://github.com/ */
const shortRepo = (url: string) => url.replace(/^https?:\/\/(www\.)?github\.com\//, "").replace(/^https?:\/\//, "");

// What the update fixes: only with scans on, and when something newer is out
const canCompare = computed(() => scansOn.value && (!!image.value?.updateInfo?.newerTag || image.value?.updateInfo?.status === "update"));
const compareKey = computed(() => {
    const info = image.value?.updateInfo;
    return info ? `${info.ref} ${info.status} ${info.newerTag ?? ""}` : "";
});
const compare = ref<CompareState | null>(null);
const compareOpen = ref(false);
/**
 * A comparison finished: load again, it may have scanned this image
 * @param state The comparison now
 */
function onCompare(state: CompareState | null) {
    const wasRunning = compare.value?.running;
    compare.value = state;
    if (wasRunning && !state?.running) {
        load();
    }
}

// Vulnerabilities and packages
const total = (counts: ScanCounts) => SEVERITIES.reduce((sum, sev) => sum + counts[sev], 0);
const packageSummary = computed(() => fullScan.value ? t("imagePackagesFound", [ fullScan.value.packages ]) : t("loading"));
/** The signature check failed, or a rule wants one the image lacks */
const sigBad = computed(() => !!signature.value && (signature.value.status === "invalid" || signatureKey(signature.value) === "rule"));

// Remove
const removing = ref(false);
const removeBusy = ref(false);

/** Remove each of its tags, or by ID when it has none; then back to the list */
async function removeImage() {
    const current = image.value;
    if (!current) {
        return;
    }
    removeBusy.value = true;
    let last: { ok: boolean; msg?: string } = { ok: true };
    for (const ref of current.tags.length > 0 ? current.tags : [ current.id ]) {
        last = await new Promise(resolve => root.emitAgent(endpoint.value, "removeImage", ref, resolve));
        if (!last.ok) {
            break;
        }
    }
    removeBusy.value = false;
    if (last.ok) {
        removing.value = false;
        root.toastSuccess(t("imageRemovedFreed", [ title.value, formatBytes(current.sizeBytes) ]));
        router.push(listLink.value);
    } else {
        root.toastRes(last);
    }
}
const platform = computed(() => image.value ? [ image.value.os, image.value.architecture, image.value.variant ].filter(Boolean).join("/") : "");
const running = computed(() => image.value?.users.filter(u => u.running).length ?? 0);
const command = computed(() => image.value ? [ ...image.value.entrypoint, ...image.value.cmd ].join(" ") : "");

// Tabs
const tab = ref<Tab>(TABS.includes(route.query.tab as Tab) ? route.query.tab as Tab : "overview");
const tabs = computed(() => [
    {
        value: "overview",
        label: t("securityOverview"),
    },
    ...(sigOn.value ? [{
        value: "origin",
        label: t("imageOrigin"),
    }] : []),
    {
        value: "layers",
        label: `${t("imageLayers")} (${image.value?.layers.length ?? 0})`,
    },
    {
        value: "vulns",
        label: scan.value ? `${t("vulnerabilities")} (${fullScan.value?.findings.length ?? "…"})` : t("vulnerabilities"),
    },
    {
        value: "packages",
        label: fullScan.value ? `${t("sbomPackages")} (${fullScan.value.packages})` : t("sbomPackages"),
    },
]);
watch(tab, (value) => {
    router.replace({ query: { ...route.query,
        tab: value === "overview" ? undefined : value } });
});

// Labels: the first ten, then all
const allLabels = ref(false);
const labels = computed(() => Object.entries(image.value?.labels ?? {}).sort(([ a ], [ b ]) => a.localeCompare(b)));
const shownLabels = computed(() => allLabels.value ? labels.value : labels.value.slice(0, 10));

// Layers
const filesOnly = ref(false);
const openLayers = ref(new Set<number>());
const numberedLayers = computed(() => (image.value?.layers ?? []).map((layer, i) => ({ ...layer,
    index: i + 1 })));
const shownLayers = computed(() => filesOnly.value ? numberedLayers.value.filter(l => l.sizeBytes > 0) : numberedLayers.value);
const biggest = computed(() => Math.max(1, ...numberedLayers.value.map(l => l.sizeBytes)));
const barWidth = (size: number) => size > 0 ? Math.max(2, Math.round(size / biggest.value * 100)) : 0;

// Findings per layer, and going between a layer and its findings
const layerFilter = ref("");
const highlight = ref(0);
const layerFindings = computed(() => {
    const byLayer = new Map<string, { counts: ScanCounts; total: number; sources: string[] }>();
    for (const f of fullScan.value?.findings ?? []) {
        if (!f.layer) {
            continue;
        }
        const entry = byLayer.get(f.layer) ?? { counts: Object.fromEntries(SEVERITIES.map(s => [ s, 0 ])) as ScanCounts,
            total: 0,
            sources: [] };
        entry.counts[f.severity]++;
        entry.total++;
        const label = findingSource(f, fullScan.value?.ref ?? "").label;
        if (!entry.sources.includes(label)) {
            entry.sources.push(label);
        }
        byLayer.set(f.layer, entry);
    }
    return byLayer;
});

/**
 * Show the findings of one layer
 * @param diffId Layer DiffID
 */
function showLayerFindings(diffId: string) {
    layerFilter.value = diffId;
    tab.value = "vulns";
}

/**
 * Show one build step on the Layers tab
 * @param index Step number
 */
async function openLayer(index: number) {
    filesOnly.value = false;
    tab.value = "layers";
    highlight.value = index;
    await nextTick();
    const el = document.querySelector<HTMLElement>(`[data-layer="${index}"]`);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
}

/**
 * Show a long step whole, or cut again
 * @param index Layer number
 */
function toggleLayer(index: number) {
    const next = new Set(openLayers.value);
    if (next.has(index)) {
        next.delete(index);
    } else {
        next.add(index);
    }
    openLayers.value = next;
}

/**
 * Copy text to the clipboard
 * @param text Text
 */
async function copy(text: string) {
    try {
        await navigator.clipboard.writeText(text);
        root.toastSuccess(t("copied"));
    } catch (e) {
        root.toastError(t("copyFailed"));
    }
}
</script>

<style scoped lang="scss">
.image-page__back {
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-2);
    margin-bottom: var(--dk-space-3);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
    text-decoration: none;

    &:hover {
        color: var(--dk-color-text-strong);
    }
}

.image-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--dk-space-3) var(--dk-space-4);
    margin-bottom: var(--dk-space-4);
}

.image-page__title-wrap {
    min-width: 0;
}

.image-page__title {
    margin: 0 0 var(--dk-space-2);
    color: var(--dk-color-text-strong);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xl);
    font-weight: 500;
    letter-spacing: -0.01em;
    word-break: break-all;
}

.image-page__facts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-1) var(--dk-space-2);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.image-page__pinned {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--dk-color-text);
}

.image-page__tag {
    padding: 0 6px;
    border: 1px solid var(--dk-color-border-strong);
    border-radius: var(--dk-radius-xs);
    background: var(--dk-color-surface-sunken);
    color: var(--dk-color-text);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
    line-height: 1.6;
}

.image-page__mono {
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
}

.image-page__code {
    padding: 1px 5px;
    border-radius: var(--dk-radius-sm);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-strong);
    font-size: 0.85em;
    word-break: break-all;

    &--small {
        font-size: 0.75em;
    }
}

.image-page__link {
    color: var(--dk-color-accent-text);
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }
}

.image-page__more {
    padding: 0;
    border: 0;
    background: none;
    color: var(--dk-color-accent-text);
    font-size: var(--dk-font-size-sm);
}

.image-page__state {
    color: var(--dk-color-text-strong);

    &::before {
        display: inline-block;
        width: 7px;
        height: 7px;
        margin-right: var(--dk-space-2);
        border-radius: 50%;
        background: var(--dk-color-status-exited);
        content: "";
    }

    &--on::before {
        background: var(--dk-color-status-active);
    }
}

.image-overview {
    display: grid;
    gap: var(--dk-space-4);
    margin-top: var(--dk-space-3);
}

.image-cards {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--dk-space-3);

    @media (max-width: 1399.98px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (max-width: 767.98px) {
        grid-template-columns: minmax(0, 1fr);
    }
}

/* Same columns as the cards: versions under the update card, details beside */
.image-split {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--dk-space-3);
    align-items: start;

    > .image-details {
        grid-column: 2 / -1;
    }

    @media (max-width: 1399.98px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (max-width: 767.98px) {
        grid-template-columns: minmax(0, 1fr);

        > .image-details {
            grid-column: auto;
        }
    }
}

.image-side {
    display: grid;
    gap: var(--dk-space-3);
}

/* Chips in a card's head */
.image-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0 8px;
    border-radius: var(--dk-radius-pill);
    background: color-mix(in srgb, var(--dk-color-text-muted) 14%, transparent);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-weight: 600;
    line-height: 1.7;
    white-space: nowrap;

    &--good {
        background: color-mix(in srgb, var(--dk-color-status-active) 14%, transparent);
        color: var(--dk-color-status-active);
    }

    /* Something needs attention: a dot, no fill; the card stays plain */
    &--bad {
        padding-left: 0;
        background: none;
        color: var(--dk-color-status-exited);

        &::before {
            content: "";
            width: 7px;
            height: 7px;
            margin-right: 2px;
            border-radius: 50%;
            background: currentcolor;
        }
    }

    &--new {
        background: color-mix(in srgb, var(--dk-color-accent) 16%, transparent);
        color: var(--dk-color-accent-text);
    }

    &--this {
        background: color-mix(in srgb, var(--dk-color-meter) 18%, transparent);
        color: var(--dk-color-meter);
    }
}

/* UpdateCell as a chip, in its own colour; a dot when there is something to do */
.image-upd-chip {
    padding: 0 8px;
    border-radius: var(--dk-radius-pill);
    background: color-mix(in srgb, currentcolor 14%, transparent);
    line-height: 1.7;
    white-space: nowrap;

    &.upd-cell--newer,
    &.upd-cell--update {
        padding-left: 0;
        background: none;

        &::before {
            content: "";
            width: 7px;
            height: 7px;
            margin-right: 2px;
            border-radius: 50%;
            background: currentcolor;
        }
    }
}

.image-card__text {
    margin: 0;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
    overflow-wrap: anywhere;
}

.image-card__dl {
    display: grid;
    gap: var(--dk-space-2);
    margin: 0;

    dt {
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
    }

    dd {
        margin: 0;
        color: var(--dk-color-text-strong);
        overflow-wrap: anywhere;
    }
}

.image-big {
    color: var(--dk-color-text-strong);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-lg);
    font-weight: 600;
    overflow-wrap: anywhere;
}

.image-big__new {
    text-decoration: underline 2px var(--dk-color-accent);
    text-underline-offset: 5px;
}

/* Severity tiles */
.sev-tiles {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
}

.sev-tile {
    display: grid;
    padding: 6px 2px;
    border-radius: var(--dk-radius-xs);
    text-align: center;

    b {
        font-size: 18px;
        font-variant-numeric: tabular-nums;
        line-height: 1.25;
    }

    span {
        overflow: hidden;
        font-size: 11px;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &--critical {
        background: color-mix(in srgb, var(--dk-color-status-exited) 16%, transparent);
        color: var(--dk-color-status-exited);
    }

    &--high {
        background: color-mix(in srgb, #f97316 16%, transparent);
        color: #e8590c;
    }

    &--medium {
        background: color-mix(in srgb, var(--dk-color-warning) 15%, transparent);
        color: var(--dk-color-status-warning);
    }

    &--low {
        background: color-mix(in srgb, var(--dk-color-text-muted) 12%, transparent);
        color: var(--dk-color-text-muted);
    }

    &--unknown {
        background: color-mix(in srgb, var(--dk-color-text-muted) 6%, transparent);
        color: var(--dk-color-text-muted);
    }

    &--zero {
        opacity: 0.45;
    }
}

/* Details */
.image-details .dk-panel__body {
    display: grid;
    gap: var(--dk-space-3);

    .image-facts {
        padding: 0;
        border-top: 0;
    }
}

.image-details__desc {
    margin: 0;
}

.image-details__source {
    max-width: 50%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.image-fold {
    border-top: 1px solid var(--dk-color-border);

    summary {
        display: flex;
        align-items: center;
        gap: var(--dk-space-1);
        padding: var(--dk-space-3) var(--dk-space-4);
        color: var(--dk-color-text-strong);
        font-weight: 500;
        cursor: pointer;
        list-style: none;

        &::-webkit-details-marker {
            display: none;
        }

        &::after {
            content: "▸";
            margin-left: auto;
            color: var(--dk-color-text-muted);
        }
    }

    &[open] summary::after {
        content: "▾";
    }

    .image-facts {
        padding-top: 0;
        border-top: 0;
    }
}

/* Versions */
.image-versions {
    margin: 0;
    padding: 0;
    list-style: none;
}

.image-versions__row {
    display: flex;
    align-items: center;
    gap: var(--dk-space-2);
    padding: var(--dk-space-2) 0;
    border-top: 1px solid var(--dk-color-border);

    &:first-child {
        padding-top: 0;
        border-top: 0;
    }

    &--this .image-versions__tag {
        color: var(--dk-color-text-strong);
        font-weight: 600;
    }
}

.image-versions__tag {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.image-versions__meta {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    white-space: nowrap;
}

.image-facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--dk-space-3) var(--dk-space-4);
    margin: 0;
    padding: var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);

    dt {
        margin-bottom: 2px;
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
    }

    dd {
        margin: 0;
        min-width: 0;
        color: var(--dk-color-text-strong);
    }
}

.image-facts__wide {
    grid-column: 1 / -1;
}

.image-facts__id {
    display: flex;
    align-items: flex-start;
    gap: var(--dk-space-2);
}

.image-facts__copy {
    padding: 0 4px;
    border: 0;
    background: none;
    color: var(--dk-color-text-muted);

    &:hover {
        color: var(--dk-color-text-strong);
    }
}

.image-facts__list {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}

.image-kv {
    margin: 0;
    padding: 0;
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
    list-style: none;

    li {
        padding: 2px 0;
        overflow-wrap: anywhere;
    }
}

.image-kv__key {
    color: var(--dk-color-text-strong);
}

.image-kv__value {
    color: var(--dk-color-text-muted);
}

.image-users {
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--dk-space-2);
        padding: var(--dk-space-2) 0;
        border-top: 1px solid var(--dk-color-border);
        font-size: var(--dk-font-size-sm);

        &:first-child {
            padding-top: 0;
            border-top: 0;
        }
    }
}

.image-users__stack {
    font-size: var(--dk-font-size-xs);
}

// Layers
#image-panel-layers,
.image-scan,
.image-noscan {
    margin-top: var(--dk-space-3);
}

.image-layers__head {
    flex-wrap: wrap;
}

.image-sig .dk-panel__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dk-space-2);
}

.image-sig__state {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--dk-space-2);

    :deep(.sig-badge) {
        font-size: var(--dk-font-size-sm);
        font-weight: 600;
    }
}

.image-sig__explain {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.image-sig__signer,
.image-sig__message {
    overflow-wrap: anywhere;
}

.image-prov {
    margin-top: var(--dk-space-2);
    padding-top: var(--dk-space-3);
    border-top: 1px solid var(--dk-color-border);
}

.image-prov__state {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--dk-font-size-sm);
    font-weight: 600;

    &--verified {
        color: var(--dk-color-status-active);
    }

    &--present,
    &--unchecked {
        color: var(--dk-color-text);
    }

    &--invalid {
        color: var(--dk-color-status-exited);
    }

    &--error {
        color: var(--dk-color-maintenance);
    }
}

.image-prov__repo {
    overflow-wrap: anywhere;
}

.image-sig__rules {
    margin-left: var(--dk-space-2);
    font-size: var(--dk-font-size-xs);
}

.image-layers__hint {
    display: flex;
    align-items: baseline;
    gap: var(--dk-space-2);
    margin: 0;
    padding: var(--dk-space-2) var(--dk-space-4);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.image-layers__toggle {
    margin: 0 0 0 auto;
    font-size: var(--dk-font-size-sm);
}

.image-layers {
    margin: 0;
    padding: 0;
    list-style: none;
}

.image-layer {
    display: grid;
    grid-template-columns: 2rem minmax(0, 1fr) 9rem;
    gap: var(--dk-space-3);
    align-items: start;
    padding: var(--dk-space-2) var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);

    &--empty {
        .image-layer__step,
        .image-layer__size {
            color: var(--dk-color-text-muted);
        }
    }

    &--highlight {
        outline: none;
        background: color-mix(in srgb, var(--dk-color-accent) 10%, transparent);
        box-shadow: inset 3px 0 0 var(--dk-color-accent);
    }

    @media (max-width: 575.98px) {
        grid-template-columns: 1.5rem minmax(0, 1fr);

        .image-layer__size {
            grid-column: 2;
            align-items: flex-start;
        }
    }
}

.image-layer__index {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-variant-numeric: tabular-nums;
    line-height: 1.8;
    text-align: right;
}

.image-layer__main {
    min-width: 0;
}

.image-layer__step {
    display: -webkit-box;
    overflow: hidden;
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-xs);
    white-space: pre-wrap;
    word-break: break-all;
    cursor: pointer;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;

    &--open {
        display: block;
        -webkit-line-clamp: unset;
    }
}

.image-layer__meta {
    display: block;
    margin-top: 2px;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.image-layer__vulns {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2);
    margin-top: var(--dk-space-1, 4px);
    padding: 2px 8px 2px 4px;
    border: 1px solid var(--dk-color-border);
    border-radius: 6px;
    background: var(--dk-color-surface-sunken);
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-xs);

    &:hover {
        border-color: var(--dk-color-accent);
    }
}

.image-layer__sources {
    color: var(--dk-color-text-muted);
}

.image-layer__size {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    font-size: var(--dk-font-size-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.image-layer__bar {
    display: block;
    width: 100%;
    max-width: 9rem;
    height: 4px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--dk-color-hover);

    span {
        display: block;
        height: 100%;
        background: var(--dk-color-meter);
    }
}

// Scan tabs
.image-scan {
    padding: var(--dk-space-3) var(--dk-space-4) var(--dk-space-4);
}

.image-scan__summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2) var(--dk-space-3);
    margin-bottom: var(--dk-space-3);
}

.image-scan__meta {
    flex: 1 1 auto;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.image-scan__link {
    font-size: var(--dk-font-size-sm);
}

.image-noscan {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--dk-space-2);
    padding: var(--dk-space-6, 40px) var(--dk-space-4);
    text-align: center;

    p {
        margin: 0;
        color: var(--dk-color-text-muted);
    }
}

.image-noscan__icon {
    color: var(--dk-color-text-muted);
    font-size: 1.75rem;
}
</style>
