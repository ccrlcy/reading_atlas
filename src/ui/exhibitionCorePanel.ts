/**
 * Reading Atlas — Exhibition Core Phase 1 UI Panel.
 *
 * Rendered inside `ExhibitionManagerDrawer` when the user toggles `내 전시 프로젝트`.
 * Supports:
 *   - My Exhibitions list (venue type, privacy, publication state, counts, updated date)
 *   - Create Exhibition (PERSONAL_LIBRARY or INDEPENDENT_VENUE, defaults to PRIVATE / DRAFT)
 *   - Independent Venue quick creation
 *   - Exhibition Management (edit metadata, privacy/publication, delete with source preservation notice)
 *   - Collection Management (create, rename, reorder ↑/↓, delete detaching items safely)
 *   - Content Connection (attach/detach/move WRITING from Creator Studio or BOOK/QUOTE/JOURNAL/OBJECT refs)
 */
import * as coreStore from '../exhibition/coreStore';
import {
  CORE_PRIVACY_META,
  CORE_SOURCE_TYPE_META,
  CORE_VENUE_TYPE_META,
  type CorePrivacyScope,
  type CorePublicationState,
  type CoreSourceType,
  type ExhibitionProject,
  type ExhibitionProjectDetail,
  type ExhibitionVenue,
  type ExhibitionVenueType
} from '../exhibition/coreTypes';
import * as creationStore from '../creator/creationStore';
import { openExhibitionGallery } from '../scene/ExhibitionGalleryView';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

export class ExhibitionCorePanel {
  private projects: ExhibitionProject[] = [];
  private venues: ExhibitionVenue[] = [];
  private activeDetail: ExhibitionProjectDetail | null = null;
  private createOpen = false;
  private statusMsg = '';
  private statusIsError = false;
  private loading = false;
  private pendingDeleteProjectId: string | null = null;
  private pendingDeleteColId: string | null = null;
  private editingColId: string | null = null;
  private sourceFilter: CoreSourceType | 'ALL' = 'ALL';
  private draftVenueType: ExhibitionVenueType = 'PERSONAL_LIBRARY';

  constructor(
    private readonly getSpaceId: () => string | null,
    private readonly onChanged: () => void
  ) {}

  async load(): Promise<void> {
    this.loading = true;
    this.onChanged();
    const [pRes, vRes] = await Promise.all([coreStore.listProjects(), coreStore.listVenues()]);
    if (pRes.ok && pRes.data) this.projects = pRes.data;
    if (vRes.ok && vRes.data) this.venues = vRes.data;
    if (pRes.offline || vRes.offline) {
      this.setStatus('오프라인 캐시를 표시 중입니다. 온라인 연결 시 서버에 동기화됩니다.', false);
    }
    this.loading = false;
    this.onChanged();
  }

  private setStatus(msg: string, isError: boolean): void {
    this.statusMsg = msg;
    this.statusIsError = isError;
  }

  private mapError(err?: string): string {
    switch (err) {
      case 'private_source_cannot_be_public':
        return '비공개 또는 초안 상태의 원본 콘텐츠는 PUBLIC 전시에 연결할 수 없습니다.';
      case 'duplicate_name':
        return '같은 이름의 컬렉션이 이미 존재합니다.';
      case 'duplicate_item':
        return '이미 이 전시에 연결된 콘텐츠입니다.';
      case 'forbidden':
        return '권한이 없습니다. 본인 소유 항목만 변경할 수 있습니다.';
      case 'venue_in_use':
        return '전시가 연결된 독립 전시관은 삭제할 수 없습니다.';
      case 'invalid_title':
      case 'invalid_name':
        return '제목/이름을 입력해 주세요.';
      case 'invalid_space_id':
        return '개인 도서관 공간을 먼저 열어 주세요.';
      case 'invalid_venue_id':
        return '독립 전시관을 먼저 만들거나 선택해 주세요.';
      case 'network_error':
        return '네트워크 연결이 필요합니다.';
      default:
        return err ? `요청 실패 (${err})` : '요청을 처리하지 못했습니다.';
    }
  }

  render(): string {
    const statusHtml = this.statusMsg
      ? `<div class="exm__notice${this.statusIsError ? ' is-error' : ''}" data-exc-status>${esc(this.statusMsg)}</div>`
      : '';

    if (this.loading && this.projects.length === 0 && !this.activeDetail) {
      return `<section class="exc" data-exc-root>${statusHtml}<p class="exm__hint">전시 프로젝트 불러오는 중…</p></section>`;
    }

    if (this.activeDetail) {
      return `<section class="exc" data-exc-root>${statusHtml}${this.renderDetail(this.activeDetail)}</section>`;
    }

    const listHtml =
      this.projects.length === 0
        ? `<div class="exm__empty"><p class="exm__empty-en">No exhibitions yet.</p><p class="exm__empty-ko">개인 도서관 전시실 또는 독립 전시관으로 첫 전시를 만들어 보세요.</p></div>`
        : this.projects
            .map((p) => {
              const vt = CORE_VENUE_TYPE_META[p.venueType];
              const pm = CORE_PRIVACY_META[p.privacyScope];
              return `
                <article class="exc-card" data-exc-card="${esc(p.id)}">
                  <div class="exc-card__head">
                    <strong>${esc(p.title)}</strong>
                    <span class="exc-badge">${esc(pm.labelEn)} · ${p.publicationState === 'PUBLISHED' ? '게시됨' : '초안'}</span>
                  </div>
                  ${p.subtitle ? `<p class="exc-card__sub">${esc(p.subtitle)}</p>` : ''}
                  <div class="exc-card__meta">
                    <span>${esc(vt.labelKo)}</span>
                    <span>컬렉션 ${p.collectionCount}</span>
                    <span>콘텐츠 ${p.itemCount}</span>
                    <span>${fmtDate(p.updatedAt)}</span>
                  </div>
                  <div class="exc-card__actions">
                    <button type="button" class="lib-btn lib-btn--primary" data-exc-open="${esc(p.id)}">전시 관리</button>
                    <button type="button" class="lib-btn" data-exc-open-3d="${esc(p.id)}">3D 전시실 열기</button>
                    <button type="button" class="lib-btn lib-btn--danger" data-exc-del="${esc(p.id)}">삭제</button>
                  </div>
                  ${
                    this.pendingDeleteProjectId === p.id
                      ? `<div class="exm-col-confirm">
                           <p>전시와 컬렉션·연결 목록만 삭제됩니다. <strong>원본 책·문장·글·기록은 그대로 유지됩니다.</strong></p>
                           <div class="exm-col-confirm__actions">
                             <button type="button" class="lib-btn lib-btn--danger" data-exc-del-confirm="${esc(p.id)}">삭제하기</button>
                             <button type="button" class="lib-btn" data-exc-del-cancel>취소</button>
                           </div>
                         </div>`
                      : ''
                  }
                </article>
              `;
            })
            .join('');

    return `
      <section class="exc" data-exc-root>
        <div class="exm__form-head">
          <strong>내 전시 프로젝트 (${this.projects.length})</strong>
          <button type="button" class="lib-btn lib-btn--primary" data-exc-create-toggle>${this.createOpen ? '닫기' : '+ 새 전시 만들기'}</button>
        </div>
        ${statusHtml}
        ${this.createOpen ? this.renderCreateForm() : ''}
        <div class="exc-list">${listHtml}</div>
        <p class="exm__footnote">독립 전시관 3D 자유 건축·배치 편집기는 Phase 2에서 제공됩니다.</p>
      </section>
    `;
  }

  private renderCreateForm(): string {
    const spaceId = this.getSpaceId();
    const venueOptions = this.venues
      .map((v) => `<option value="${esc(v.id)}">${esc(v.name)}</option>`)
      .join('');
    return `
      <div class="exm-cols" data-exc-create-form>
        <div class="exm__step"><span>01</span> 전시 기본 정보</div>
        <div class="exm-col-form">
          <input type="text" class="exm-col-input" data-exc-new-title maxlength="60" placeholder="전시 제목 (필수)" />
          <input type="text" class="exm-col-input" data-exc-new-subtitle maxlength="100" placeholder="부제 (선택)" />
          <textarea class="exm-col-input" data-exc-new-desc maxlength="600" rows="2" placeholder="전시 소개 (선택)"></textarea>
          <input type="text" class="exm-col-input" data-exc-new-theme maxlength="40" placeholder="전시 주제 (예: 사유와 기록)" />
          <input type="text" class="exm-col-input" data-exc-new-cover maxlength="300" placeholder="대표 이미지 경로 (선택, https:// 또는 /)" />
        </div>
        <div class="exm__step"><span>02</span> 공간 유형</div>
        <div class="exm__visseg" role="group" aria-label="공간 유형">
          <button type="button" class="${this.draftVenueType === 'PERSONAL_LIBRARY' ? 'is-active' : ''}" data-exc-venue-type="PERSONAL_LIBRARY">개인 도서관 전시실</button>
          <button type="button" class="${this.draftVenueType === 'INDEPENDENT_VENUE' ? 'is-active' : ''}" data-exc-venue-type="INDEPENDENT_VENUE">독립 전시관</button>
        </div>
        ${
          this.draftVenueType === 'PERSONAL_LIBRARY'
            ? `<p class="exm__hint">현재 개인 도서관 공간(${spaceId ? esc(spaceId) : '미선택'})에 전시실을 연결합니다.</p>`
            : `<div class="exm-col-form">
                 <select class="exm-col-input" data-exc-new-venue-id aria-label="독립 전시관 선택">
                   ${venueOptions || '<option value="">등록된 독립 전시관이 없습니다</option>'}
                 </select>
                 <div class="exc-inline-venue">
                   <input type="text" class="exm-col-input" data-exc-venue-name maxlength="48" placeholder="새 독립 전시관 이름" />
                   <button type="button" class="lib-btn" data-exc-venue-create>전시관 추가</button>
                 </div>
               </div>`
        }
        <div class="exm__step"><span>03</span> 공개 범위 (기본: PRIVATE)</div>
        <select class="exm-col-input" data-exc-new-privacy aria-label="공개 범위">
          <option value="PRIVATE" selected>비공개 · PRIVATE</option>
          <option value="VISITORS">방문자 공개 · VISITORS</option>
          <option value="PUBLIC">전체 공개 · PUBLIC</option>
        </select>
        <div class="exm-col-form__actions">
          <button type="button" class="lib-btn lib-btn--primary" data-exc-create-submit>전시 생성</button>
          <button type="button" class="lib-btn" data-exc-create-toggle>취소</button>
        </div>
      </div>
    `;
  }

  private renderDetail(detail: ExhibitionProjectDetail): string {
    const p = detail.exhibition;
    const cols = [...detail.collections].sort((a, b) => a.sortOrder - b.sortOrder);
    const items = detail.items.filter((i) => this.sourceFilter === 'ALL' || i.sourceType === this.sourceFilter);
    const creations = creationStore.loadCreations();

    const colOptionsHtml = [
      '<option value="">미분류</option>',
      ...cols.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
    ].join('');

    const colRowsHtml =
      cols.length === 0
        ? '<p class="exm__hint">아직 컬렉션이 없습니다.</p>'
        : `<ul class="exm-cols__list">${cols
            .map((c, idx) => {
              const cnt = detail.items.filter((i) => i.collectionId === c.id).length;
              if (this.editingColId === c.id) {
                return `
                  <li class="exm-col-row is-editing">
                    <div class="exm-col-form">
                      <input type="text" class="exm-col-input" data-exc-col-edit-name="${esc(c.id)}" value="${esc(c.name)}" maxlength="32" />
                      <input type="text" class="exm-col-input" data-exc-col-edit-desc="${esc(c.id)}" value="${esc(c.description)}" maxlength="120" />
                      <div class="exm-col-form__actions">
                        <button type="button" class="lib-btn lib-btn--primary" data-exc-col-save="${esc(c.id)}">저장</button>
                        <button type="button" class="lib-btn" data-exc-col-cancel>취소</button>
                      </div>
                    </div>
                  </li>
                `;
              }
              return `
                <li class="exm-col-row">
                  <div class="exm-col-row__info">
                    <span class="exm-col-row__name">${esc(c.name)}</span>
                    ${c.description ? `<span class="exm-col-row__desc">${esc(c.description)}</span>` : ''}
                  </div>
                  <div class="exm-col-row__right">
                    <span class="exm-col-row__count">${cnt}점</span>
                    <button type="button" class="exm__linkbtn" data-exc-col-move="${esc(c.id)}" data-dir="-1" ${idx === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="exm__linkbtn" data-exc-col-move="${esc(c.id)}" data-dir="1" ${idx === cols.length - 1 ? 'disabled' : ''}>↓</button>
                    <button type="button" class="exm__linkbtn" data-exc-col-edit="${esc(c.id)}">수정</button>
                    <button type="button" class="exm__linkbtn is-danger" data-exc-col-del="${esc(c.id)}">삭제</button>
                  </div>
                  ${
                    this.pendingDeleteColId === c.id
                      ? `<div class="exm-col-confirm">
                           <p>컬렉션만 삭제됩니다. <strong>연결된 콘텐츠(${cnt}점)는 ‘미분류’로 해제되고 원본 자료는 유지됩니다.</strong></p>
                           <div class="exm-col-confirm__actions">
                             <button type="button" class="lib-btn lib-btn--danger" data-exc-col-del-confirm="${esc(c.id)}">삭제하기</button>
                             <button type="button" class="lib-btn" data-exc-col-del-cancel>취소</button>
                           </div>
                         </div>`
                      : ''
                  }
                </li>
              `;
            })
            .join('')}</ul>`;

    const creationOpts = creations
      .map((c) => `<option value="${esc(c.id)}" data-label="${esc(c.title)}">[${c.status === 'saved' ? '저장됨' : '초안'}] ${esc(c.title)}</option>`)
      .join('');

    const itemRowsHtml =
      items.length === 0
        ? '<p class="exm__hint">연결된 콘텐츠가 없습니다.</p>'
        : `<ul class="exm-cols__list">${items
            .map((item) => {
              const sm = CORE_SOURCE_TYPE_META[item.sourceType];
              const moveOpts = [
                `<option value="" ${item.collectionId === null ? 'selected' : ''}>미분류</option>`,
                ...cols.map(
                  (c) => `<option value="${esc(c.id)}" ${item.collectionId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`
                )
              ].join('');
              return `
                <li class="exm-col-row">
                  <div class="exm-col-row__info">
                    <span class="exm-col-row__name">${esc(item.sourceLabel || item.sourceId)}</span>
                    <span class="exm-col-row__meta">${esc(sm.labelKo)} · ${esc(item.sourceId)}</span>
                  </div>
                  <div class="exm-col-row__right">
                    <select class="exc-mini-select" data-exc-item-move="${esc(item.id)}" aria-label="컬렉션 이동">${moveOpts}</select>
                    <button type="button" class="exm__linkbtn is-danger" data-exc-item-detach="${esc(item.id)}">해제</button>
                  </div>
                </li>
              `;
            })
            .join('')}</ul>`;

    return `
      <div class="exc-detail">
        <div class="exm__form-head">
          <button type="button" class="exm__linkbtn" data-exc-back>← 목록으로</button>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="lib-btn lib-btn--primary" data-exc-open-3d-detail>3D 전시실 열기</button>
            <span class="exc-badge">${esc(CORE_VENUE_TYPE_META[p.venueType].labelKo)}</span>
          </div>
        </div>

        <div class="exm-cols">
          <div class="exm__step"><span>01</span> 전시 정보 &amp; 공개 범위</div>
          <div class="exm-col-form">
            <input type="text" class="exm-col-input" data-exc-edit-title value="${esc(p.title)}" maxlength="60" placeholder="전시 제목" />
            <input type="text" class="exm-col-input" data-exc-edit-subtitle value="${esc(p.subtitle)}" maxlength="100" placeholder="부제" />
            <textarea class="exm-col-input" data-exc-edit-desc maxlength="600" rows="2" placeholder="전시 소개">${esc(p.description)}</textarea>
            <input type="text" class="exm-col-input" data-exc-edit-theme value="${esc(p.theme)}" maxlength="40" placeholder="주제" />
            <input type="text" class="exm-col-input" data-exc-edit-cover value="${esc(p.coverImage)}" maxlength="300" placeholder="대표 이미지 경로" />
            <div class="exc-row-2">
              <select class="exm-col-input" data-exc-edit-privacy aria-label="공개 범위">
                <option value="PRIVATE" ${p.privacyScope === 'PRIVATE' ? 'selected' : ''}>비공개 · PRIVATE</option>
                <option value="VISITORS" ${p.privacyScope === 'VISITORS' ? 'selected' : ''}>방문자 공개 · VISITORS</option>
                <option value="PUBLIC" ${p.privacyScope === 'PUBLIC' ? 'selected' : ''}>전체 공개 · PUBLIC</option>
              </select>
              <select class="exm-col-input" data-exc-edit-pub aria-label="게시 상태">
                <option value="DRAFT" ${p.publicationState === 'DRAFT' ? 'selected' : ''}>초안 · DRAFT</option>
                <option value="PUBLISHED" ${p.publicationState === 'PUBLISHED' ? 'selected' : ''}>게시됨 · PUBLISHED</option>
              </select>
            </div>
            <div class="exm-col-form__actions">
              <button type="button" class="lib-btn lib-btn--primary" data-exc-edit-save>정보 저장</button>
            </div>
          </div>
        </div>

        <div class="exm-cols">
          <div class="exm__step"><span>02</span> 전시 컬렉션 (${cols.length})</div>
          ${colRowsHtml}
          <div class="exm-col-form">
            <input type="text" class="exm-col-input" data-exc-col-new-name maxlength="32" placeholder="새 컬렉션 이름" />
            <input type="text" class="exm-col-input" data-exc-col-new-desc maxlength="120" placeholder="간단한 설명 (선택)" />
            <div class="exm-col-form__actions">
              <button type="button" class="lib-btn lib-btn--primary" data-exc-col-create>컬렉션 추가</button>
            </div>
          </div>
        </div>

        <div class="exm-cols">
          <div class="exm__step"><span>03</span> 전시 콘텐츠 연결 (${detail.items.length})</div>
          <div class="exm-col-form">
            <div class="exc-row-2">
              <select class="exm-col-input" data-exc-item-type aria-label="콘텐츠 유형">
                <option value="WRITING">나의 글 · WRITING</option>
                <option value="BOOK">책 · BOOK</option>
                <option value="QUOTE">문장 · QUOTE</option>
                <option value="JOURNAL">독서 기록 · JOURNAL</option>
                <option value="OBJECT">오브젝트 · OBJECT</option>
              </select>
              <select class="exm-col-input" data-exc-item-col aria-label="컬렉션 지정">${colOptionsHtml}</select>
            </div>
            ${
              creations.length > 0
                ? `<select class="exm-col-input" data-exc-item-creation aria-label="CREATOR STUDIO 글 선택">${creationOpts}</select>`
                : ''
            }
            <input type="text" class="exm-col-input" data-exc-item-source-id maxlength="120" placeholder="원본 ID (글 선택 시 자동 입력, 또는 책/문장/오브젝트 ID)" />
            <input type="text" class="exm-col-input" data-exc-item-source-label maxlength="80" placeholder="표시 이름 (선택)" />
            <div class="exm-col-form__actions">
              <button type="button" class="lib-btn lib-btn--primary" data-exc-item-attach>전시에 연결</button>
            </div>
          </div>
          <div class="exc-filter-row">
            ${(['ALL', 'WRITING', 'BOOK', 'QUOTE', 'JOURNAL', 'OBJECT'] as const)
              .map(
                (t) =>
                  `<button type="button" class="exm__linkbtn${this.sourceFilter === t ? ' is-active' : ''}" data-exc-filter="${t}">${
                    t === 'ALL' ? '전체' : CORE_SOURCE_TYPE_META[t].labelKo
                  }</button>`
              )
              .join('')}
          </div>
          ${itemRowsHtml}
          <p class="exm__footnote">콘텐츠 연결을 해제해도 <strong>원본 자료는 삭제되지 않습니다.</strong></p>
        </div>
      </div>
    `;
  }

  async handleClick(target: HTMLElement, root: HTMLElement): Promise<boolean> {
    const hit = (sel: string): HTMLElement | null => target.closest<HTMLElement>(sel);

    if (hit('[data-exc-create-toggle]')) {
      this.createOpen = !this.createOpen;
      this.onChanged();
      return true;
    }
    const vtBtn = hit('[data-exc-venue-type]');
    if (vtBtn) {
      const next = vtBtn.dataset.excVenueType;
      if (next === 'PERSONAL_LIBRARY' || next === 'INDEPENDENT_VENUE') {
        this.draftVenueType = next;
        this.onChanged();
      }
      return true;
    }
    if (hit('[data-exc-venue-create]')) {
      const nameEl = root.querySelector<HTMLInputElement>('[data-exc-venue-name]');
      const name = nameEl?.value.trim() ?? '';
      const res = await coreStore.createVenue({ name });
      if (!res.ok || !res.data) {
        this.setStatus(this.mapError(res.error), true);
      } else {
        this.venues = [res.data, ...this.venues];
        this.setStatus(`독립 전시관 ‘${res.data.name}’을 추가했습니다.`, false);
      }
      this.onChanged();
      return true;
    }
    if (hit('[data-exc-create-submit]')) {
      const title = root.querySelector<HTMLInputElement>('[data-exc-new-title]')?.value ?? '';
      const subtitle = root.querySelector<HTMLInputElement>('[data-exc-new-subtitle]')?.value ?? '';
      const description = root.querySelector<HTMLTextAreaElement>('[data-exc-new-desc]')?.value ?? '';
      const theme = root.querySelector<HTMLInputElement>('[data-exc-new-theme]')?.value ?? '';
      const coverImage = root.querySelector<HTMLInputElement>('[data-exc-new-cover]')?.value ?? '';
      const privacyScope = (root.querySelector<HTMLSelectElement>('[data-exc-new-privacy]')?.value ?? 'PRIVATE') as CorePrivacyScope;
      const venueId = root.querySelector<HTMLSelectElement>('[data-exc-new-venue-id]')?.value ?? null;
      const res = await coreStore.createProject({
        title,
        subtitle,
        description,
        theme,
        coverImage,
        venueType: this.draftVenueType,
        spaceId: this.draftVenueType === 'PERSONAL_LIBRARY' ? this.getSpaceId() : null,
        venueId: this.draftVenueType === 'INDEPENDENT_VENUE' ? venueId : null,
        privacyScope,
        publicationState: 'DRAFT'
      });
      if (!res.ok || !res.data) {
        this.setStatus(this.mapError(res.error), true);
      } else {
        this.projects = [res.data, ...this.projects];
        this.createOpen = false;
        this.setStatus(`전시 ‘${res.data.title}’을 생성했습니다.`, false);
      }
      this.onChanged();
      return true;
    }
    const open3dBtn = hit('[data-exc-open-3d]');
    if (open3dBtn) {
      const id = open3dBtn.dataset.excOpen3d;
      if (id) {
        const res = await coreStore.getProjectDetail(id);
        if (res.ok && res.data) {
          openExhibitionGallery(res.data);
        } else {
          this.setStatus(this.mapError(res.error), true);
          this.onChanged();
        }
      }
      return true;
    }
    if (hit('[data-exc-open-3d-detail]') && this.activeDetail) {
      openExhibitionGallery(this.activeDetail);
      return true;
    }
    const openBtn = hit('[data-exc-open]');
    if (openBtn) {
      const id = openBtn.dataset.excOpen;
      if (id) {
        const res = await coreStore.getProjectDetail(id);
        if (res.ok && res.data) {
          this.activeDetail = res.data;
          this.statusMsg = '';
        } else {
          this.setStatus(this.mapError(res.error), true);
        }
        this.onChanged();
      }
      return true;
    }
    if (hit('[data-exc-back]')) {
      this.activeDetail = null;
      await this.load();
      return true;
    }
    const delProjBtn = hit('[data-exc-del]');
    if (delProjBtn) {
      const id = delProjBtn.dataset.excDel ?? null;
      this.pendingDeleteProjectId = this.pendingDeleteProjectId === id ? null : id;
      this.onChanged();
      return true;
    }
    if (hit('[data-exc-del-cancel]')) {
      this.pendingDeleteProjectId = null;
      this.onChanged();
      return true;
    }
    const delProjConfirm = hit('[data-exc-del-confirm]');
    if (delProjConfirm) {
      const id = delProjConfirm.dataset.excDelConfirm;
      if (id) {
        const res = await coreStore.deleteProject(id);
        this.pendingDeleteProjectId = null;
        if (res.ok) {
          this.projects = this.projects.filter((p) => p.id !== id);
          this.setStatus('전시를 삭제했습니다. 원본 자료는 그대로 유지됩니다.', false);
        } else {
          this.setStatus(this.mapError(res.error), true);
        }
        this.onChanged();
      }
      return true;
    }
    if (hit('[data-exc-edit-save]') && this.activeDetail) {
      const pid = this.activeDetail.exhibition.id;
      const res = await coreStore.updateProject(pid, {
        title: root.querySelector<HTMLInputElement>('[data-exc-edit-title]')?.value ?? '',
        subtitle: root.querySelector<HTMLInputElement>('[data-exc-edit-subtitle]')?.value ?? '',
        description: root.querySelector<HTMLTextAreaElement>('[data-exc-edit-desc]')?.value ?? '',
        theme: root.querySelector<HTMLInputElement>('[data-exc-edit-theme]')?.value ?? '',
        coverImage: root.querySelector<HTMLInputElement>('[data-exc-edit-cover]')?.value ?? '',
        privacyScope: (root.querySelector<HTMLSelectElement>('[data-exc-edit-privacy]')?.value ?? 'PRIVATE') as CorePrivacyScope,
        publicationState: (root.querySelector<HTMLSelectElement>('[data-exc-edit-pub]')?.value ?? 'DRAFT') as CorePublicationState
      });
      if (res.ok && res.data) {
        this.activeDetail.exhibition = res.data;
        this.setStatus('전시 정보를 저장했습니다.', false);
      } else {
        this.setStatus(this.mapError(res.error), true);
      }
      this.onChanged();
      return true;
    }
    if (hit('[data-exc-col-create]') && this.activeDetail) {
      const pid = this.activeDetail.exhibition.id;
      const name = root.querySelector<HTMLInputElement>('[data-exc-col-new-name]')?.value ?? '';
      const description = root.querySelector<HTMLInputElement>('[data-exc-col-new-desc]')?.value ?? '';
      const res = await coreStore.createProjectCollection(pid, { name, description });
      if (res.ok && res.data) {
        this.activeDetail.collections = [...this.activeDetail.collections, res.data];
        this.setStatus(`컬렉션 ‘${res.data.name}’을 추가했습니다.`, false);
      } else {
        this.setStatus(this.mapError(res.error), true);
      }
      this.onChanged();
      return true;
    }
    const editColBtn = hit('[data-exc-col-edit]');
    if (editColBtn) {
      this.editingColId = editColBtn.dataset.excColEdit ?? null;
      this.onChanged();
      return true;
    }
    if (hit('[data-exc-col-cancel]')) {
      this.editingColId = null;
      this.onChanged();
      return true;
    }
    const saveColBtn = hit('[data-exc-col-save]');
    if (saveColBtn && this.activeDetail) {
      const colId = saveColBtn.dataset.excColSave;
      if (colId) {
        const name = root.querySelector<HTMLInputElement>(`[data-exc-col-edit-name="${colId}"]`)?.value ?? '';
        const description = root.querySelector<HTMLInputElement>(`[data-exc-col-edit-desc="${colId}"]`)?.value ?? '';
        const res = await coreStore.updateProjectCollection(this.activeDetail.exhibition.id, colId, { name, description });
        if (res.ok && res.data) {
          this.activeDetail.collections = this.activeDetail.collections.map((c) => (c.id === colId ? res.data! : c));
          this.editingColId = null;
          this.setStatus('컬렉션을 수정했습니다.', false);
        } else {
          this.setStatus(this.mapError(res.error), true);
        }
        this.onChanged();
      }
      return true;
    }
    const moveColBtn = hit('[data-exc-col-move]');
    if (moveColBtn && this.activeDetail) {
      const colId = moveColBtn.dataset.excColMove;
      const dir = Number(moveColBtn.dataset.dir ?? '0');
      const sorted = [...this.activeDetail.collections].sort((a, b) => a.sortOrder - b.sortOrder);
      const idx = sorted.findIndex((c) => c.id === colId);
      const swap = idx + dir;
      if (idx >= 0 && swap >= 0 && swap < sorted.length) {
        [sorted[idx], sorted[swap]] = [sorted[swap], sorted[idx]];
        const ids = sorted.map((c) => c.id);
        const res = await coreStore.reorderProjectCollections(this.activeDetail.exhibition.id, ids);
        if (res.ok) {
          this.activeDetail.collections = sorted.map((c, i) => ({ ...c, sortOrder: i }));
        } else {
          this.setStatus(this.mapError(res.error), true);
        }
        this.onChanged();
      }
      return true;
    }
    const delColBtn = hit('[data-exc-col-del]');
    if (delColBtn) {
      const id = delColBtn.dataset.excColDel ?? null;
      this.pendingDeleteColId = this.pendingDeleteColId === id ? null : id;
      this.onChanged();
      return true;
    }
    if (hit('[data-exc-col-del-cancel]')) {
      this.pendingDeleteColId = null;
      this.onChanged();
      return true;
    }
    const delColConfirm = hit('[data-exc-col-del-confirm]');
    if (delColConfirm && this.activeDetail) {
      const colId = delColConfirm.dataset.excColDelConfirm;
      if (colId) {
        const res = await coreStore.deleteProjectCollection(this.activeDetail.exhibition.id, colId);
        this.pendingDeleteColId = null;
        if (res.ok) {
          this.activeDetail.collections = this.activeDetail.collections.filter((c) => c.id !== colId);
          this.activeDetail.items = this.activeDetail.items.map((i) =>
            i.collectionId === colId ? { ...i, collectionId: null } : i
          );
          this.setStatus('컬렉션을 삭제했습니다. 연결된 항목은 ‘미분류’로 유지됩니다.', false);
        } else {
          this.setStatus(this.mapError(res.error), true);
        }
        this.onChanged();
      }
      return true;
    }
    if (hit('[data-exc-item-attach]') && this.activeDetail) {
      const pid = this.activeDetail.exhibition.id;
      const sourceType = (root.querySelector<HTMLSelectElement>('[data-exc-item-type]')?.value ?? 'WRITING') as CoreSourceType;
      const colVal = root.querySelector<HTMLSelectElement>('[data-exc-item-col]')?.value ?? '';
      const manualId = root.querySelector<HTMLInputElement>('[data-exc-item-source-id]')?.value.trim() ?? '';
      const manualLabel = root.querySelector<HTMLInputElement>('[data-exc-item-source-label]')?.value.trim() ?? '';
      const crSelect = root.querySelector<HTMLSelectElement>('[data-exc-item-creation]');
      const crId = sourceType === 'WRITING' && !manualId ? (crSelect?.value ?? '') : '';
      const sourceId = manualId || crId;
      const crLabel = crSelect?.selectedOptions?.[0]?.dataset.label ?? '';
      const sourceLabel = manualLabel || crLabel || sourceId;
      const res = await coreStore.attachProjectItem(pid, {
        sourceType,
        sourceId,
        sourceLabel,
        collectionId: colVal || null
      });
      if (res.ok && res.data) {
        this.activeDetail.items = [...this.activeDetail.items, res.data];
        this.setStatus(`‘${res.data.sourceLabel}’을 전시에 연결했습니다.`, false);
      } else {
        this.setStatus(this.mapError(res.error), true);
      }
      this.onChanged();
      return true;
    }
    const detachBtn = hit('[data-exc-item-detach]');
    if (detachBtn && this.activeDetail) {
      const itemId = detachBtn.dataset.excItemDetach;
      if (itemId) {
        const res = await coreStore.detachProjectItem(this.activeDetail.exhibition.id, itemId);
        if (res.ok) {
          this.activeDetail.items = this.activeDetail.items.filter((i) => i.id !== itemId);
          this.setStatus('전시 연결을 해제했습니다. 원본 자료는 보존됩니다.', false);
        } else {
          this.setStatus(this.mapError(res.error), true);
        }
        this.onChanged();
      }
      return true;
    }
    const filterBtn = hit('[data-exc-filter]');
    if (filterBtn) {
      const f = filterBtn.dataset.excFilter as CoreSourceType | 'ALL';
      this.sourceFilter = f;
      this.onChanged();
      return true;
    }
    return false;
  }

  async handleChange(target: HTMLElement): Promise<boolean> {
    if (target.matches('select[data-exc-item-move]') && this.activeDetail) {
      const itemId = target.dataset.excItemMove ?? '';
      const val = (target as HTMLSelectElement).value;
      const res = await coreStore.updateProjectItem(this.activeDetail.exhibition.id, itemId, {
        collectionId: val || null
      });
      if (res.ok && res.data) {
        this.activeDetail.items = this.activeDetail.items.map((i) => (i.id === itemId ? res.data! : i));
      } else {
        this.setStatus(this.mapError(res.error), true);
      }
      this.onChanged();
      return true;
    }
    return false;
  }
}
