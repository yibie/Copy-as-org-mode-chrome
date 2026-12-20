/*!
 * This Source Code Form is subject to the terms of the Mozilla Public License,
 * v. 2.0 (MPL-2.0). If a copy of the MPL was not distributed with this file,
 * You can obtain one at https://mozilla.org/MPL/2.0/.
 */

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Title on one line, bare URL on the next. Line breaks inside the title are collapsed so it stays one line. */
export function titleAndUrl(title: string, url: string): { org: string, html: string } {
    const oneLine = title.replace(/\s+/g, ' ').trim() || url
    return {
        org: `${oneLine}\n${url}`,
        html: `${escapeHtml(oneLine)}<br><a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`,
    }
}
