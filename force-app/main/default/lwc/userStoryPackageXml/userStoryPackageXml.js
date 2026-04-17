import { LightningElement, api, wire } from 'lwc';
import { CloseActionScreenEvent } from 'lightning/actions';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { getRelatedListRecords } from 'lightning/uiRelatedListApi';

const API_VERSION = '60.0';

// Actions that mean "delete this metadata" -> destructiveChanges.xml
const DESTRUCTIVE_ACTIONS = new Set([
    'remove',
    'delete',
    'destructive',
    'destructivechange',
    'destructive change'
]);

// Actions that mean "retrieve only, don't deploy" -> grouped under
// an inline <!-- RetrieveOnly --> comment inside each <types> block.
const RETRIEVE_ONLY_ACTIONS = new Set([
    'retrieveonly',
    'retrieve only',
    'retrieve_only'
]);

const TYPE_FIELD = 'copado__User_Story_Metadata__c.copado__Type__c';
const NAME_FIELD = 'copado__User_Story_Metadata__c.copado__Metadata_API_Name__c';
const ACTION_FIELD = 'copado__User_Story_Metadata__c.copado__Action__c';

export default class UserStoryPackageXml extends LightningElement {
    @api recordId;

    packageXml = '';
    destructiveXml = '';
    packageStats;
    destructiveStats;
    errorMessage;
    loading = true;

    @wire(getRelatedListRecords, {
        parentRecordId: '$recordId',
        relatedListId: 'copado__User_Story_Metadata__r',
        fields: [TYPE_FIELD, NAME_FIELD, ACTION_FIELD],
        sortBy: [TYPE_FIELD],
        pageSize: 1999
    })
    wiredMetadata({ data, error }) {
        if (data) {
            this.errorMessage = undefined;
            this.buildAll(data.records || []);
            this.loading = false;
        } else if (error) {
            this.errorMessage = this.extractError(error);
            this.packageXml = '';
            this.destructiveXml = '';
            this.packageStats = undefined;
            this.destructiveStats = undefined;
            this.loading = false;
        }
    }

    // ---------- Classify + build ----------

    buildAll(records) {
        // type -> { add: Set<string>, retrieveOnly: Set<string>, destructive: Set<string> }
        const typeMap = new Map();
        let skipped = 0;

        for (const rec of records) {
            const fields = rec.fields || {};
            const type = this.fieldValue(fields, 'copado__Type__c');
            const name = this.fieldValue(fields, 'copado__Metadata_API_Name__c');
            const rawAction = this.fieldValue(fields, 'copado__Action__c');
            const action = (rawAction || '').toString().toLowerCase().trim();

            if (!type || !name) {
                skipped++;
                continue;
            }

            if (!typeMap.has(type)) {
                typeMap.set(type, {
                    add: new Set(),
                    retrieveOnly: new Set(),
                    destructive: new Set()
                });
            }
            const bucket = typeMap.get(type);

            if (DESTRUCTIVE_ACTIONS.has(action) || action.includes('delete')) {
                bucket.destructive.add(name);
            } else if (
                RETRIEVE_ONLY_ACTIONS.has(action) ||
                action.includes('retrieve')
            ) {
                bucket.retrieveOnly.add(name);
            } else {
                bucket.add.add(name);
            }
        }

        this.buildPackageXml(typeMap, skipped);
        this.buildDestructiveXml(typeMap);
    }

    buildPackageXml(typeMap, skipped) {
        const sortedTypes = [...typeMap.keys()]
            .filter((t) => {
                const b = typeMap.get(t);
                return b.add.size > 0 || b.retrieveOnly.size > 0;
            })
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

        const lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<Package xmlns="http://soap.sforce.com/2006/04/metadata">'
        ];

        let totalAdd = 0;
        let totalRetrieve = 0;

        for (const type of sortedTypes) {
            const bucket = typeMap.get(type);
            const addMembers = [...bucket.add].sort((a, b) =>
                a.localeCompare(b, undefined, { sensitivity: 'base' })
            );
            const roMembers = [...bucket.retrieveOnly].sort((a, b) =>
                a.localeCompare(b, undefined, { sensitivity: 'base' })
            );

            totalAdd += addMembers.length;
            totalRetrieve += roMembers.length;

            lines.push('    <types>');
            for (const m of addMembers) {
                lines.push(`        <members>${this.escapeXml(m)}</members>`);
            }
            if (roMembers.length > 0) {
                if (addMembers.length > 0) {
                    lines.push('');
                }
                lines.push('        <!-- RetrieveOnly -->');
                for (const m of roMembers) {
                    lines.push(`        <members>${this.escapeXml(m)}</members>`);
                }
            }
            lines.push(`        <name>${this.escapeXml(type)}</name>`);
            lines.push('    </types>');
        }

        lines.push(`    <version>${API_VERSION}</version>`);
        lines.push('</Package>');

        this.packageXml = lines.join('\n');
        this.packageStats = {
            types: sortedTypes.length,
            add: totalAdd,
            retrieveOnly: totalRetrieve,
            skipped
        };
    }

    buildDestructiveXml(typeMap) {
        const sortedTypes = [...typeMap.keys()]
            .filter((t) => typeMap.get(t).destructive.size > 0)
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

        if (sortedTypes.length === 0) {
            this.destructiveXml = '';
            this.destructiveStats = { types: 0, members: 0 };
            return;
        }

        const lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<Package xmlns="http://soap.sforce.com/2006/04/metadata">'
        ];

        let total = 0;
        for (const type of sortedTypes) {
            const members = [...typeMap.get(type).destructive].sort((a, b) =>
                a.localeCompare(b, undefined, { sensitivity: 'base' })
            );
            total += members.length;

            lines.push('    <types>');
            for (const m of members) {
                lines.push(`        <members>${this.escapeXml(m)}</members>`);
            }
            lines.push(`        <name>${this.escapeXml(type)}</name>`);
            lines.push('    </types>');
        }
        // destructiveChanges.xml must NOT contain <version> per SF docs,
        // but a companion package.xml with <version> is still required at deploy.
        lines.push('</Package>');

        this.destructiveXml = lines.join('\n');
        this.destructiveStats = { types: sortedTypes.length, members: total };
    }

    // ---------- Helpers ----------

    fieldValue(fields, apiName) {
        const f = fields[apiName];
        if (f == null) return null;
        if (typeof f === 'object' && 'value' in f) return f.value;
        return f;
    }

    escapeXml(value) {
        if (value == null) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    extractError(error) {
        if (!error) return 'Unknown error';
        if (typeof error === 'string') return error;
        if (Array.isArray(error.body)) {
            return error.body.map((e) => e.message).join(', ');
        }
        if (error.body && typeof error.body.message === 'string') {
            return error.body.message;
        }
        if (error.message) return error.message;
        return JSON.stringify(error);
    }

    // ---------- Getters for the template ----------

    get loaded() {
        return !this.loading && !this.errorMessage;
    }

    get hasPackageXml() {
        return !this.loading && !this.errorMessage && !!this.packageXml && this.packageStats?.types > 0;
    }

    get hasDestructiveXml() {
        return !this.loading && !this.errorMessage && !!this.destructiveXml && this.destructiveStats?.types > 0;
    }

    get packageEmpty() {
        return !this.loading && !this.errorMessage && (!this.packageStats || this.packageStats.types === 0);
    }

    get destructiveEmpty() {
        return !this.loading && !this.errorMessage && (!this.destructiveStats || this.destructiveStats.types === 0);
    }

    get packageStatsLabel() {
        if (!this.packageStats) return '';
        const s = this.packageStats;
        const parts = [
            `${s.types} type${s.types === 1 ? '' : 's'}`,
            `${s.add} Add`,
            `${s.retrieveOnly} RetrieveOnly`
        ];
        if (s.skipped > 0) parts.push(`${s.skipped} skipped`);
        parts.push(`API ${API_VERSION}`);
        return parts.join(' • ');
    }

    get destructiveStatsLabel() {
        if (!this.destructiveStats) return '';
        const s = this.destructiveStats;
        return `${s.types} type${s.types === 1 ? '' : 's'} • ${s.members} member${s.members === 1 ? '' : 's'}`;
    }

    get destructiveTabLabel() {
        const count = this.destructiveStats?.members || 0;
        return count > 0 ? `destructiveChanges.xml (${count})` : 'destructiveChanges.xml';
    }

    // ---------- Actions ----------

    handleCopyPackage() {
        this.copyToClipboard(this.packageXml, 'package.xml');
    }

    handleCopyDestructive() {
        this.copyToClipboard(this.destructiveXml, 'destructiveChanges.xml');
    }

    handleDownloadPackage() {
        this.downloadFile(this.packageXml, 'package.xml');
    }

    handleDownloadDestructive() {
        this.downloadFile(this.destructiveXml, 'destructiveChanges.xml');
    }

    handleClose() {
        this.dispatchEvent(new CloseActionScreenEvent());
    }

    async copyToClipboard(text, label) {
        if (!text) return;
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
            } else {
                this.fallbackCopy(text);
            }
            this.toast('Copied', `${label} copied to clipboard`, 'success');
        } catch (e) {
            this.toast('Copy failed', this.extractError(e), 'error');
        }
    }

    fallbackCopy(text) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'absolute';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
    }

    downloadFile(text, filename) {
        if (!text) return;
        try {
            // Lightning Web Security only whitelists a small set of Blob MIME
            // types for createObjectURL. application/xml is rejected with
            // "Unsupported MIME type", so we use text/plain — the .xml file
            // extension still makes the OS treat it as XML.
            const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            // Fallback: data URL (works even if createObjectURL is blocked).
            try {
                const dataUrl =
                    'data:text/plain;charset=utf-8,' + encodeURIComponent(text);
                const a = document.createElement('a');
                a.href = dataUrl;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            } catch (err) {
                this.toast('Download failed', this.extractError(err), 'error');
            }
        }
    }

    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}