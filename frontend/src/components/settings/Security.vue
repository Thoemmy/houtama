<template>
    <div>
        <SettingsCard v-if="settingsLoaded" :title="$t('settingsAuthentication')" danger>
            <SettingsRow :label="settings.disableAuth ? $t('authDisabledTitle') : $t('authEnabledTitle')" :hint="settings.disableAuth ? $t('authDisabledHint') : $t('authEnabledHint')">
                <DkButton v-if="settings.disableAuth" id="enableAuth-btn" variant="primary" icon="lock" @click="enableAuth">{{ $t("Enable Auth") }}</DkButton>
                <DkButton v-else id="disableAuth-btn" variant="outline-danger" @click="confirmDisableAuth">{{ $t("Disable Auth") }}</DkButton>
            </SettingsRow>
        </SettingsCard>

        <SettingsCard v-if="settingsLoaded && !settings.disableAuth" id="sessions-card" :title="$t('sessionsTitle')" :description="$t('sessionsDesc')">
            <SettingsRow :label="$t('sessionHoursLabel')">
                <div class="segmented" role="radiogroup" :aria-label="$t('sessionHoursLabel')">
                    <button
                        v-for="n in SESSION_HOURS"
                        :id="`session-hours-${n}`"
                        :key="n"
                        type="button"
                        role="radio"
                        class="segmented__item"
                        :class="{ active: sessionHours === n }"
                        :aria-checked="sessionHours === n"
                        @click="sessionHours !== n && settingsContext.saveSetting('sessionHours', n)"
                    >
                        {{ $t("sessionHours", [ n ], n) }}
                    </button>
                </div>
            </SettingsRow>
            <SettingsRow :label="$t('rememberDaysLabel')">
                <div class="segmented" role="radiogroup" :aria-label="$t('rememberDaysLabel')">
                    <button
                        v-for="n in REMEMBER_DAYS"
                        :id="`remember-days-${n}`"
                        :key="n"
                        type="button"
                        role="radio"
                        class="segmented__item"
                        :class="{ active: rememberDays === n }"
                        :aria-checked="rememberDays === n"
                        @click="rememberDays !== n && settingsContext.saveSetting('rememberDays', n)"
                    >
                        {{ $t("sessionDays", [ n ], n) }}
                    </button>
                </div>
            </SettingsRow>
        </SettingsCard>

        <SingleSignOn />

        <SettingsCard v-if="settingsLoaded" :title="$t('auditLog')" :description="$t('auditRetentionDesc')">
            <SettingsRow :label="$t('auditRetention')">
                <div class="segmented" role="radiogroup" :aria-label="$t('auditRetention')">
                    <button
                        v-for="days in AUDIT_RETENTION"
                        :id="`audit-retention-${days}`"
                        :key="days"
                        type="button"
                        role="radio"
                        class="segmented__item"
                        :class="{ active: auditRetention === days }"
                        :aria-checked="auditRetention === days"
                        @click="auditRetention !== days && settingsContext.saveSetting('auditRetentionDays', days)"
                    >
                        {{ days === 0 ? $t("auditRetentionForever") : $t("auditRetentionDays", [ days ], days) }}
                    </button>
                </div>
            </SettingsRow>
            <SettingsRow :label="$t('logsAuditLink')">
                <router-link to="/logs/audit" class="security-audit-link">{{ $t("logsOpenAudit") }}</router-link>
            </SettingsRow>
        </SettingsCard>

        <Confirm ref="confirmDisableAuth" btn-style="btn-danger" :yes-text="$t('I understand, please disable')" :no-text="$t('Leave')" @yes="disableAuth">
            <i18n-t keypath="disableauth.message1" tag="p">
                <template #disableAuth>
                    <strong>{{ $t('disableAuth') }}</strong>
                </template>
            </i18n-t>

            <i18n-t keypath="disableauth.message2" tag="p">
                <template #scenarios>
                    <strong>{{ $t('scenarios') }}</strong>
                </template>
            </i18n-t>

            <p>{{ $t("Please use this option carefully!") }}</p>

            <div class="mb-3">
                <label for="current-password2" class="form-label">
                    {{ $t("Current Password") }}
                </label>
                <input
                    id="current-password2"
                    v-model="password.currentPassword"
                    type="password"
                    class="form-control"
                    required
                />
            </div>
        </Confirm>
    </div>
</template>

<script>
import { SETTINGS_CONTEXT } from "./context";
import Confirm from "../../components/Confirm.vue";
import SingleSignOn from "./SingleSignOn.vue";
import SettingsCard from "./SettingsCard.vue";
import SettingsRow from "./SettingsRow.vue";
import DkButton from "../ui/DkButton.vue";

export default {
    components: {
        Confirm,
        SingleSignOn,
        SettingsCard,
        SettingsRow,
        DkButton,
    },
    inject: {
        settingsContext: { from: SETTINGS_CONTEXT },
    },

    data() {
        return {
            AUDIT_RETENTION: [ 30, 90, 365, 0 ],
            // As in backend/sessions.ts
            SESSION_HOURS: [ 8, 24, 72, 168 ],
            REMEMBER_DAYS: [ 7, 30, 90 ],
            password: {
                currentPassword: "",
            }
        };
    },

    computed: {
        settings() {
            return this.settingsContext.settings;
        },
        saveSettings() {
            return this.settingsContext.saveSettings;
        },
        settingsLoaded() {
            return this.settingsContext.settingsLoaded;
        },
        sessionHours() {
            const hours = this.settings.sessionHours;
            return this.SESSION_HOURS.includes(hours) ? hours : 24;
        },
        rememberDays() {
            const days = this.settings.rememberDays;
            return this.REMEMBER_DAYS.includes(days) ? days : 30;
        },
        auditRetention() {
            const days = this.settings.auditRetentionDays;
            return this.AUDIT_RETENTION.includes(days) ? days : 90;
        },
    },

    methods: {
        /** Disable authentication for web app access */
        disableAuth() {
            this.settings.disableAuth = true;

            // Need current password to disable auth
            // Set it to empty if done
            this.saveSettings(() => {
                this.password.currentPassword = "";
                this.$root.username = null;
                this.$root.socketIO.token = "autoLogin";
            }, this.password.currentPassword);
        },

        /** Enable authentication for web app access */
        enableAuth() {
            this.settings.disableAuth = false;
            this.saveSettings();
            this.$root.storage().removeItem("token");
            location.reload();
        },

        /** Show confirmation dialog for disable auth */
        confirmDisableAuth() {
            this.$refs.confirmDisableAuth.show();
        },

    },
};
</script>

<style scoped lang="scss">
.security-user {
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-2);
    margin-right: var(--dk-space-2);
    color: var(--dk-color-text-strong);
    font-weight: 500;
}

.security-input,
.security-field {
    width: 260px;
    max-width: 100%;
}

.security-actions {
    display: flex;
    justify-content: flex-end;
    padding: 0 0 var(--dk-space-3);
}
</style>
