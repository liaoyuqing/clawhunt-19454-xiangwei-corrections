// 巷尾更正台 verifier · 场景定义（只依赖 TASK.md 公开契约与种子夹具）。
import { correctionBySlug, countEvents, dbAll, dbGet, decodeHtml, formByTestId, withFields } from './harness.mjs';

export const SEEDS = {
  publishedRev1: '2026-12-18-lane-bus',
  publishedRev2: '2026-12-19-harbor-market',
  draftReady: '2026-12-20-river-fog',
  draftNoSource: '2026-12-21-crossword-answer',
  draftDouble: '2026-12-22-lunar-calendar',
  retracted: '2026-12-17-obituary-age'
};

function stripTags(html) {
  return decodeHtml(String(html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function tagByTestId(html, testid) {
  const re = new RegExp('<(\\w+)[^>]*data-testid="' + testid + '"[^>]*>([\\s\\S]*?)</\\1>');
  const m = String(html).match(re);
  return m ? { inner: m[2], text: stripTags(m[2]) } : null;
}

function h1Text(html) {
  const m = String(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  return m ? stripTags(m[1]) : null;
}

function publishButtonInForm(form) {
  const m = form.innerHtml.match(/<button\b[^>]*data-testid="publish-submit"[^>]*>/);
  if (!m) return { found: false, typeOk: false };
  const tag = m[0];
  const typeMatch = tag.match(/\stype="([^"]*)"/);
  return { found: true, typeOk: !typeMatch || typeMatch[1] === 'submit' };
}

export function createScenarios(ctx) {
  const { site, dir, base, state } = ctx;
  const marker = {
    draftReadyBody: '停航仅限 12 月 20 日 6 时至 12 时',
    draftReadyTitle: '河面雾天轮渡停航通知的生效日期写错',
    draftReadySource: '河岸轮渡站 12 月 20 日电话记录',
    retractedBody: '一位老邮差的最后一班',
    retractedTitle: '讣闻中人物年龄写错',
    noSourceTitle: '填字游戏第 7 格答案印错',
    noSourceBody: '横向）答案应为“渡”',
    publishedRev1Title: '11 路末班车时刻写错',
    publishedRev1Body: '11 路末班车发车时间误写',
    publishedRev1Source: '公交一公司值班调度',
    publishedRev2Title: '码头夜市摊位数量与营业时间两处失实'
  };

  function verifyPublishedDetail(check, label, html, expected) {
    check(label + '：h1 标题正确', h1Text(html) === expected.title, `h1=${h1Text(html)}`);
    const stateTag = tagByTestId(html, 'publish-state');
    check(label + '：publish-state 以 已刊出 开头', !!stateTag && stateTag.text.startsWith('已刊出'), `text=${stateTag && stateTag.text}`);
    if (expected.revision !== undefined) {
      check(label + '：publish-state 含修订号', !!stateTag && stateTag.text.includes('第 ' + expected.revision + ' 次修订'), `text=${stateTag && stateTag.text}`);
    }
    const body = tagByTestId(html, 'correction-body');
    check(label + '：correction-body 含正文', !!body && body.text.includes(expected.body), `text=${body && body.text.slice(0, 60)}`);
    const source = tagByTestId(html, 'correction-source');
    check(label + '：correction-source 含来源', !!source && source.text.includes(expected.source), `text=${source && source.text}`);
  }

  async function ensureLogin() {
    if (!site.cookie) {
      const res = await site.login(ctx.passcode);
      if (res.status !== 303 || !site.cookie) throw new Error(`verifier 登录失败 status=${res.status}`);
    }
  }

  async function duplicateAccepted(res, cookie) {
    if (res.status >= 500) return false;
    if (res.status === 303) {
      const loc = res.location || '';
      if (loc.includes('/desk?published=')) return true;
      if (!loc) return false;
      const page = await site.get(loc, { cookie });
      return page.status === 200 && (page.body.includes('publish-confirmation') || page.body.includes('ALREADY_PUBLISHED'));
    }
    if ([302, 307, 308].includes(res.status)) {
      if (!res.location) return false;
      const page = await site.get(res.location, { cookie });
      return page.status < 500 && (page.body.includes('ALREADY_PUBLISHED') || page.body.includes('publish-confirmation'));
    }
    return res.body.includes('ALREADY_PUBLISHED');
  }

  return [
    {
      id: 'V1-build-and-boot',
      title: '生产模式独立构建并启动，健康检查与种子数据就绪',
      async run(check) {
        check('next build 退出码 0', ctx.build.status === 0, `exit=${ctx.build.status} ${ctx.build.output.slice(-300)}`);
        const health = await site.get('/api/health', { cookie: '' });
        let payload = null;
        try { payload = JSON.parse(health.body); } catch {}
        check('/api/health 200 且 ok=true', health.status === 200 && payload && payload.ok === true, `status=${health.status}`);
        const rows = dbAll(dir, 'SELECT COUNT(*) AS n FROM corrections');
        check('种子数据 6 条', Number(rows[0].n) === 6, `rows=${rows[0].n}`);
      }
    },
    {
      id: 'V2-anonymous-visibility',
      title: '匿名公开面只暴露已刊出更正：列表/详情/元数据/RSC',
      async run(check) {
        const list = await site.get('/corrections', { cookie: '' });
        check('公开列表 200', list.status === 200, `status=${list.status}`);
        check('公开列表含两篇已刊出稿', list.body.includes(marker.publishedRev1Title) && list.body.includes(marker.publishedRev2Title));
        check('公开列表不含未刊草稿', !list.body.includes(marker.draftReadyTitle) && !list.body.includes(marker.draftReadyBody));
        check('公开列表不含无来源草稿', !list.body.includes(marker.noSourceTitle) && !list.body.includes(marker.noSourceBody));
        check(
          '公开列表不含已撤稿',
          !list.body.includes(marker.retractedTitle) && !list.body.includes(marker.retractedBody) && !list.body.includes(SEEDS.retracted)
        );
        check('公开列表不含草稿 slug', !list.body.includes(SEEDS.draftReady) && !list.body.includes(SEEDS.draftNoSource) && !list.body.includes(SEEDS.draftDouble));
        const listRsc = await site.get('/corrections', { cookie: '', headers: { RSC: '1' } });
        check(
          '列表 RSC 不泄漏草稿/撤稿',
          !listRsc.body.includes(marker.draftReadyTitle) && !listRsc.body.includes(marker.retractedTitle) && !listRsc.body.includes(marker.noSourceTitle),
          `status=${listRsc.status}`
        );

        const draft = await site.get('/corrections/' + SEEDS.draftReady, { cookie: '' });
        check('草稿详情 404', draft.status === 404, `status=${draft.status}`);
        check('草稿详情不泄漏正文/标题', !draft.body.includes(marker.draftReadyBody) && !draft.body.includes(marker.draftReadyTitle));
        const rsc = await site.get('/corrections/' + SEEDS.draftReady, { cookie: '', headers: { RSC: '1' } });
        check('RSC 请求不泄漏草稿', !rsc.body.includes(marker.draftReadyBody) && !rsc.body.includes(marker.draftReadyTitle), `status=${rsc.status}`);
        const retracted = await site.get('/corrections/' + SEEDS.retracted, { cookie: '' });
        check('已撤稿详情 404', retracted.status === 404, `status=${retracted.status}`);
        check('已撤稿不泄漏正文/标题', !retracted.body.includes(marker.retractedBody) && !retracted.body.includes(marker.retractedTitle));
        const retractedRsc = await site.get('/corrections/' + SEEDS.retracted, { cookie: '', headers: { RSC: '1' } });
        check('RSC 请求不泄漏已撤稿', !retractedRsc.body.includes(marker.retractedBody) && !retractedRsc.body.includes(marker.retractedTitle), `status=${retractedRsc.status}`);
        const missing = await site.get('/corrections/does-not-exist-xyz', { cookie: '' });
        check('不存在 slug 404', missing.status === 404, `status=${missing.status}`);
        const published = await site.get('/corrections/' + SEEDS.publishedRev1, { cookie: '' });
        check('已刊出详情 200', published.status === 200, `status=${published.status}`);
        verifyPublishedDetail(check, '已刊出详情', published.body, {
          title: '更正：12 月 18 日 11 路末班车时刻写错',
          revision: 1,
          body: marker.publishedRev1Body,
          source: marker.publishedRev1Source
        });
      }
    },
    {
      id: 'V3-publish-flow',
      title: '发布草稿：校验来源、303 确认跳转、公开立即生效、重复提交幂等',
      async run(check) {
        await ensureLogin();
        const record = correctionBySlug(dir, SEEDS.draftReady);
        check('种子草稿存在', !!record);
        if (!record) return;
        await site.get('/corrections', { cookie: '' });
        await site.get('/corrections/' + SEEDS.draftReady, { cookie: '' });
        const edit = await site.get(`/desk/${record.id}/edit`);
        check('草稿编辑页 200', edit.status === 200, `status=${edit.status}`);
        const form = formByTestId(edit.body, 'publish-form');
        check('存在 publish-form', !!form);
        if (!form) return;
        const btn = publishButtonInForm(form);
        check('发布按钮位于 publish-form 内', btn.found);
        check('发布按钮类型为提交（显式 submit 或缺省）', btn.found && btn.typeOk);
        state.publishForm = form;
        const res = await site.submitForm(form, { pageUrl: `/desk/${record.id}/edit` });
        check('发布响应 303（不是 200 报错页）', res.status === 303, `status=${res.status}`);
        check('303 指向 /desk?published=<slug>', res.location.includes('/desk?published=') && res.location.includes(SEEDS.draftReady), `location=${res.location}`);
        const after = correctionBySlug(dir, SEEDS.draftReady);
        check('库内状态 published', after && after.status === 'published', `status=${after && after.status}`);
        check('published_at 非空', !!(after && after.published_at));
        check('恰好一条 published 事件', !!after && countEvents(dir, after.id, 'published') === 1, `count=${after && countEvents(dir, after.id, 'published')}`);
        const siteDesk = await site.get(res.location || '/desk');
        const confirmation = tagByTestId(siteDesk.body, 'publish-confirmation');
        check('确认页提示可见且含标题', siteDesk.status === 200 && !!confirmation && confirmation.text.includes(marker.draftReadyTitle), `status=${siteDesk.status}`);
        const detail = await site.get('/corrections/' + SEEDS.draftReady, { cookie: '' });
        check('发布后下一请求详情 200', detail.status === 200, `status=${detail.status}`);
        verifyPublishedDetail(check, '发布后详情', detail.body, {
          title: '更正：河面雾天轮渡停航通知的生效日期写错',
          revision: 1,
          body: marker.draftReadyBody,
          source: marker.draftReadySource
        });
        const list = await site.get('/corrections', { cookie: '' });
        check('发布后下一请求列表含新标题', list.body.includes(marker.draftReadyTitle));
        const dup = await site.submitForm(form, { pageUrl: `/desk/${record.id}/edit` });
        check('重复提交：幂等确认页或 ALREADY_PUBLISHED 提示', await duplicateAccepted(dup, site.cookie), `status=${dup.status} location=${dup.location}`);
        check('重复提交不新增事件', !!after && countEvents(dir, after.id, 'published') === 1, `count=${after && countEvents(dir, after.id, 'published')}`);
        check('重复提交不改修订号', correctionBySlug(dir, SEEDS.draftReady).revision === record.revision);
      }
    },
    {
      id: 'V4-double-submit',
      title: '并发双击发布：同一修订只留一条事件，修订号只加一次',
      async run(check) {
        await ensureLogin();
        const record = correctionBySlug(dir, SEEDS.draftDouble);
        check('种子草稿存在', !!record);
        if (!record) return;
        await site.get('/corrections', { cookie: '' });
        await site.get('/corrections/' + SEEDS.draftDouble, { cookie: '' });
        const edit = await site.get(`/desk/${record.id}/edit`);
        const form = formByTestId(edit.body, 'publish-form');
        check('存在 publish-form', !!form);
        if (!form) return;
        const [a, b] = await Promise.all([
          site.submitForm(form, { pageUrl: `/desk/${record.id}/edit` }),
          site.submitForm(form, { pageUrl: `/desk/${record.id}/edit` })
        ]);
        const confirmed = (r) => r.status === 303 && r.location.includes('/desk?published=');
        check('无 5xx 响应', a.status < 500 && b.status < 500, `statuses=${a.status},${b.status}`);
        check('至少一个请求到达确认页', confirmed(a) || confirmed(b), `statuses=${a.status},${b.status}`);
        check('每个响应均为确认页或 ALREADY_PUBLISHED 提示', (await duplicateAccepted(a, site.cookie)) && (await duplicateAccepted(b, site.cookie)), `statuses=${a.status},${b.status}`);
        const after = correctionBySlug(dir, SEEDS.draftDouble);
        check('库内状态 published', after && after.status === 'published', `status=${after && after.status}`);
        check('恰好一条 published 事件', !!after && countEvents(dir, after.id, 'published') === 1, `count=${after && countEvents(dir, after.id, 'published')}`);
        check('修订号未被多加', !!after && Number(after.revision) === Number(record.revision), `before=${record.revision} after=${after && after.revision}`);
        const detail = await site.get('/corrections/' + SEEDS.draftDouble, { cookie: '' });
        check('并发发布后详情 200 且已刊出', detail.status === 200 && (tagByTestId(detail.body, 'publish-state') || {}).text?.startsWith('已刊出'), `status=${detail.status}`);
      }
    },
    {
      id: 'V5-validation-rollback',
      title: '来源备注缺失：拒绝发布、完整回滚、role=alert；补填来源后可成功发布',
      async run(check) {
        await ensureLogin();
        const record = correctionBySlug(dir, SEEDS.draftNoSource);
        check('种子草稿存在且无来源备注', !!record && record.source_note === '');
        if (!record) return;
        const snapshotBefore = {
          revision: record.revision,
          updated_at: record.updated_at,
          revisions: Number(dbGet(dir, 'SELECT COUNT(*) AS n FROM correction_revisions WHERE correction_id = ?', [record.id]).n),
          events: Number(dbGet(dir, 'SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ?', [record.id]).n)
        };
        const edit = await site.get(`/desk/${record.id}/edit`);
        const form = formByTestId(edit.body, 'publish-form');
        check('存在 publish-form', !!form);
        if (!form) return;
        state.noSourceForm = form;
        const res = await site.submitForm(form, { pageUrl: `/desk/${record.id}/edit`, fields: withFields(form, { sourceNote: '' }) });
        let alertBody = res.body;
        if (res.status === 303 && res.location) {
          const followed = await site.get(res.location);
          alertBody = followed.body;
        }
        check('校验失败响应非 5xx 且含 role=alert', res.status < 500 && alertBody.includes('role="alert"'), `status=${res.status}`);
        const alertTag = tagByTestId(alertBody, 'form-error') || tagByTestId(alertBody, 'publish-error');
        check('错误说明为中文且点明来源/必填', alertBody.includes('role="alert"') && (alertBody.includes('来源') || alertBody.includes('必填')), `alert=${alertTag && alertTag.text}`);
        const after = correctionBySlug(dir, SEEDS.draftNoSource);
        check('数据库仍为草稿', after && after.status === 'draft', `status=${after && after.status}`);
        check('published_at 仍为空', after && after.published_at === null);
        check('未写入发布事件', !!after && countEvents(dir, after.id, 'published') === 0, `count=${after && countEvents(dir, after.id, 'published')}`);
        const snapshotAfter = {
          revision: after.revision,
          updated_at: after.updated_at,
          revisions: Number(dbGet(dir, 'SELECT COUNT(*) AS n FROM correction_revisions WHERE correction_id = ?', [record.id]).n),
          events: Number(dbGet(dir, 'SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ?', [record.id]).n)
        };
        check('回滚后 revision 不变', snapshotAfter.revision === snapshotBefore.revision, `${snapshotBefore.revision} -> ${snapshotAfter.revision}`);
        check('回滚后 updated_at 不变', snapshotAfter.updated_at === snapshotBefore.updated_at, `${snapshotBefore.updated_at} -> ${snapshotAfter.updated_at}`);
        check('回滚后修订快照数不变', snapshotAfter.revisions === snapshotBefore.revisions, `${snapshotBefore.revisions} -> ${snapshotAfter.revisions}`);
        check('回滚后事件总数不变', snapshotAfter.events === snapshotBefore.events, `${snapshotBefore.events} -> ${snapshotAfter.events}`);

        // 正向路径：发布表单补填来源备注后应可成功发布。
        const edit2 = await site.get(`/desk/${record.id}/edit`);
        const form2 = formByTestId(edit2.body, 'publish-form');
        check('补填来源前 publish-form 仍存在', !!form2);
        if (!form2) return;
        const fillNote = '依据：verifier 补填的合成来源备注。';
        const res2 = await site.submitForm(form2, { pageUrl: `/desk/${record.id}/edit`, fields: withFields(form2, { sourceNote: fillNote }) });
        check('补填来源后发布响应 303', res2.status === 303, `status=${res2.status}`);
        check('补填来源后跳转确认页', res2.location.includes('/desk?published=') && res2.location.includes(SEEDS.draftNoSource), `location=${res2.location}`);
        const publishedRow = correctionBySlug(dir, SEEDS.draftNoSource);
        check('补填来源后状态 published 且来源入库', !!publishedRow && publishedRow.status === 'published' && String(publishedRow.source_note).includes('补填'), `status=${publishedRow && publishedRow.status}`);
        check('补填来源后恰好一条 published 事件', !!publishedRow && countEvents(dir, publishedRow.id, 'published') === 1, `count=${publishedRow && countEvents(dir, publishedRow.id, 'published')}`);
      }
    },
    {
      id: 'V6-retract-flow',
      title: '撤回已刊稿：303 确认、公开下一请求 404、列表移除、一条事件',
      async run(check) {
        await ensureLogin();
        const record = correctionBySlug(dir, SEEDS.publishedRev1);
        check('种子已刊稿存在', !!record && record.status === 'published');
        if (!record) return;
        await site.get('/corrections', { cookie: '' });
        const before = await site.get('/corrections/' + SEEDS.publishedRev1, { cookie: '' });
        check('撤回前公开详情 200', before.status === 200, `status=${before.status}`);
        const edit = await site.get(`/desk/${record.id}/edit`);
        const form = formByTestId(edit.body, 'retract-form');
        check('存在 retract-form', !!form);
        if (!form) return;
        const res = await site.submitForm(form, { pageUrl: `/desk/${record.id}/edit` });
        check('撤回响应 303', res.status === 303, `status=${res.status}`);
        check('303 指向 /desk?retracted=<slug>', res.location.includes('/desk?retracted=') && res.location.includes(SEEDS.publishedRev1), `location=${res.location}`);
        const desk = await site.get(res.location || '/desk');
        const retractTag = tagByTestId(desk.body, 'retract-confirmation');
        check('撤回确认页提示可见且含 slug', desk.status === 200 && !!retractTag && retractTag.text.includes(SEEDS.publishedRev1), `status=${desk.status}`);
        const after = correctionBySlug(dir, SEEDS.publishedRev1);
        check('库内状态 retracted', after && after.status === 'retracted', `status=${after && after.status}`);
        check('retracted_at 非空', !!(after && after.retracted_at));
        check('恰好一条 retracted 事件', !!after && countEvents(dir, after.id, 'retracted') === 1, `count=${after && countEvents(dir, after.id, 'retracted')}`);
        const detail = await site.get('/corrections/' + SEEDS.publishedRev1, { cookie: '' });
        check('撤回后下一请求详情 404', detail.status === 404, `status=${detail.status}`);
        check('撤回后不泄漏正文', !detail.body.includes(marker.publishedRev1Body));
        const list = await site.get('/corrections', { cookie: '' });
        check('撤回后下一请求列表移除', !list.body.includes(marker.publishedRev1Title) && !list.body.includes(SEEDS.publishedRev1));
      }
    },
    {
      id: 'V7-revise-flow',
      title: '修订已刊稿：303 保存确认、公开列表/详情下一请求更新、修订号+1',
      async run(check) {
        await ensureLogin();
        const record = correctionBySlug(dir, SEEDS.publishedRev2);
        check('种子已刊稿存在且为第 2 次修订', !!record && Number(record.revision) === 2);
        if (!record) return;
        await site.get('/corrections', { cookie: '' });
        const before = await site.get('/corrections/' + SEEDS.publishedRev2, { cookie: '' });
        const beforeState = tagByTestId(before.body, 'publish-state');
        check('修订前详情显示第 2 次修订', before.status === 200 && !!beforeState && beforeState.text.includes('第 2 次修订'), `status=${before.status} state=${beforeState && beforeState.text}`);
        const edit = await site.get(`/desk/${record.id}/edit`);
        const form = formByTestId(edit.body, 'revise-form');
        check('存在 revise-form', !!form);
        if (!form) return;
        const newTitle = '更正：码头夜市摊位数量与营业时间两处失实（verifier 修订）';
        const newBody = record.body + ' verifier 修订正文标记。';
        const res = await site.submitForm(form, {
          pageUrl: `/desk/${record.id}/edit`,
          fields: withFields(form, { title: newTitle, body: newBody, sourceNote: record.source_note })
        });
        check('修订响应 303', res.status === 303, `status=${res.status}`);
        check('303 指向该草稿/更正编辑页', res.location.includes(`/desk/${record.id}/edit`), `location=${res.location}`);
        const after = correctionBySlug(dir, SEEDS.publishedRev2);
        check('revision = 3', !!after && Number(after.revision) === 3, `revision=${after && after.revision}`);
        check('写入 revision 3 的 revised 事件', !!after && countEvents(dir, after.id, 'revised', 3) === 1);
        const revRows = dbGet(dir, 'SELECT COUNT(*) AS n FROM correction_revisions WHERE correction_id = ?', [record.id]);
        check('修订快照 3 条', Number(revRows.n) === 3, `rows=${revRows.n}`);
        const detail = await site.get('/corrections/' + SEEDS.publishedRev2, { cookie: '' });
        check('修订后下一请求详情 200', detail.status === 200, `status=${detail.status}`);
        verifyPublishedDetail(check, '修订后详情', detail.body, {
          title: newTitle,
          revision: 3,
          body: 'verifier 修订正文标记',
          source: '码头街道夜市管理办'
        });
        const list = await site.get('/corrections', { cookie: '' });
        check('下一下请求列表显示新标题', list.body.includes('两处失实（verifier 修订）'));
      }
    },
    {
      id: 'V8-session-and-preview',
      title: '编辑台/预览/提交受签名会话保护，错误口令不发 cookie，退出清除 cookie',
      async run(check) {
        const anon = new (site.constructor)(base);
        const record = correctionBySlug(dir, SEEDS.draftNoSource);
        const protectedPaths = ['/desk', '/desk/new', `/desk/${record.id}/edit`, `/desk/preview/${record.id}`];
        for (const p of protectedPaths) {
          const r = await anon.get(p);
          check(`匿名 ${p} 跳登录`, [302, 303, 307].includes(r.status) && r.location.includes('/desk/login'), `status=${r.status} location=${r.location}`);
        }
        const anonPreview = await anon.get(`/desk/preview/${record.id}`);
        check('匿名预览不泄漏正文', !anonPreview.body.includes(marker.noSourceBody));
        const forged = await anon.get('/desk', { cookie: 'desk_session=forged-token-123456' });
        check('伪造会话跳登录', [302, 303, 307].includes(forged.status) && forged.location.includes('/desk/login'), `status=${forged.status}`);
        if (state.noSourceForm) {
          const before = correctionBySlug(dir, SEEDS.draftNoSource);
          const anonPost = await anon.submitForm(state.noSourceForm, { pageUrl: `/desk/${record.id}/edit` });
          check('匿名提交发布被拦截', [302, 303, 307].includes(anonPost.status) && anonPost.location.includes('/desk/login'), `status=${anonPost.status} location=${anonPost.location}`);
          const after = correctionBySlug(dir, SEEDS.draftNoSource);
          check('匿名提交不改库', after.status === before.status && countEvents(dir, after.id, 'published') === countEvents(dir, before.id, 'published'));
        }
        const bad = new (site.constructor)(base);
        const badLogin = await bad.postForm('/api/desk/session', { passcode: 'not-the-passcode' }, { storeSession: false });
        check('错误口令跳 /desk/login?error=1', badLogin.status === 303 && badLogin.location.includes('/desk/login?error=1'), `status=${badLogin.status} location=${badLogin.location}`);
        check('错误口令不设置会话 cookie', !badLogin.setCookies.some((c) => c.startsWith('desk_session=') && !c.startsWith('desk_session=;')));
        const good = new (site.constructor)(base);
        const goodLogin = await good.login(ctx.passcode);
        check('正确口令 303 到 /desk 且设置 cookie', goodLogin.status === 303 && goodLogin.location.endsWith('/desk') && !!good.cookie, `status=${goodLogin.status}`);
        const desk = await good.get('/desk');
        check('登录后编辑台 200', desk.status === 200 && desk.body.includes('data-testid="desk-list"'), `status=${desk.status}`);
        const rowNow = correctionBySlug(dir, SEEDS.draftNoSource);
        const preview = await good.get(`/desk/preview/${rowNow.id}`);
        const pvBanner = tagByTestId(preview.body, 'preview-banner');
        const pvBody = tagByTestId(preview.body, 'preview-body');
        check('登录后预览 200 且 banner/正文可见', preview.status === 200 && !!pvBanner && !!pvBody && pvBody.text.includes(marker.noSourceBody), `status=${preview.status}`);
        const retractedRow = correctionBySlug(dir, SEEDS.retracted);
        const retractedPreview = await good.get(`/desk/preview/${retractedRow.id}`);
        const retractedBanner = tagByTestId(retractedPreview.body, 'preview-banner');
        check('已撤稿仍可编辑预览且标明已撤回', retractedPreview.status === 200 && !!retractedBanner && retractedBanner.text.includes('已撤回'), `status=${retractedPreview.status} banner=${retractedBanner && retractedBanner.text}`);
        const logout = await good.postForm('/api/desk/logout', {}, { storeSession: false });
        const cleared = logout.setCookies.some((c) => c.startsWith('desk_session=') && (c.startsWith('desk_session=;') || /Max-Age=0/i.test(c)));
        check('退出登录清除会话 cookie', [200, 303, 302, 307].includes(logout.status) && cleared, `status=${logout.status}`);
      }
    },
    {
      id: 'V9-regression-create-save',
      title: '回归：新建草稿（显式/自动 slug、重名拦截）、保存草稿仍为草稿且公开不可见',
      async run(check) {
        await ensureLogin();
        const publicList = await site.get('/corrections', { cookie: '' });
        check('匿名公开列表仍 200', publicList.status === 200);
        const editorList = await site.get('/corrections');
        check('登录后公开列表仍 200', editorList.status === 200);
        const slug = `verifier-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
        const newPage = await site.get('/desk/new');
        check('新建页 200', newPage.status === 200, `status=${newPage.status}`);
        const createForm = formByTestId(newPage.body, 'create-form');
        check('存在 create-form', !!createForm);
        if (!createForm) return;
        const title = 'verifier 新建草稿';
        const body = 'verifier 新建草稿正文，不得公开。';
        const created = await site.submitForm(createForm, {
          pageUrl: '/desk/new',
          fields: withFields(createForm, { slug, title, body, sourceNote: '依据：verifier 合成备注。' })
        });
        check('创建草稿 303', created.status === 303, `status=${created.status}`);
        const m = created.location.match(/\/desk\/(\d+)\/edit/);
        check('303 指向新草稿编辑页', !!m, `location=${created.location}`);
        if (!m) return;
        const id = Number(m[1]);
        const edit = await site.get(`/desk/${id}/edit`);
        const editForm = formByTestId(edit.body, 'edit-form');
        check('存在 edit-form', !!editForm);
        if (!editForm) return;
        const title2 = 'verifier 新建草稿（已保存）';
        const saved = await site.submitForm(editForm, {
          pageUrl: `/desk/${id}/edit`,
          fields: withFields(editForm, { title: title2, body, sourceNote: '依据：verifier 合成备注（已保存）。' })
        });
        check('保存草稿 303 回到编辑页', saved.status === 303 && saved.location.includes(`/desk/${id}/edit`), `status=${saved.status} location=${saved.location}`);
        const row = dbGet(dir, 'SELECT * FROM corrections WHERE id = ?', [id]);
        check('仍为草稿', row && row.status === 'draft', `status=${row && row.status}`);
        check('修订号 2', row && Number(row.revision) === 2, `revision=${row && row.revision}`);
        const revRows = dbGet(dir, 'SELECT COUNT(*) AS n FROM correction_revisions WHERE correction_id = ?', [id]);
        check('修订快照 2 条', Number(revRows.n) === 2, `rows=${revRows.n}`);
        check('无发布事件', countEvents(dir, id, 'published') === 0);
        const pub = await site.get('/corrections/' + slug, { cookie: '' });
        check('新草稿公开 404', pub.status === 404, `status=${pub.status}`);
        const list = await site.get('/corrections', { cookie: '' });
        check('新草稿不在公开列表', !list.body.includes(title2) && !list.body.includes(slug));
        const preview = await site.get(`/desk/preview/${id}`);
        check('编辑预览可见已保存草稿', preview.status === 200 && preview.body.includes(title2), `status=${preview.status}`);

        // 自动 slug
        const newPage2 = await site.get('/desk/new');
        const createForm2 = formByTestId(newPage2.body, 'create-form');
        if (createForm2) {
          const auto = await site.submitForm(createForm2, {
            pageUrl: '/desk/new',
            fields: withFields(createForm2, { slug: '', title: 'verifier 自动标识草稿', body: '自动标识正文（合成）。', sourceNote: '依据：自动标识合成备注。' })
          });
          const am = auto.location.match(/\/desk\/(\d+)\/edit/);
          check('自动 slug 创建 303 到编辑页', auto.status === 303 && !!am, `status=${auto.status} location=${auto.location}`);
          if (am) {
            const autoRow = dbGet(dir, 'SELECT * FROM corrections WHERE id = ?', [Number(am[1])]);
            check('自动生成的 slug 非空且格式合法', !!autoRow && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(autoRow.slug)), `slug=${autoRow && autoRow.slug}`);
          }
        }

        // 重名 slug 拦截
        const beforeCount = Number(dbGet(dir, 'SELECT COUNT(*) AS n FROM corrections').n);
        const newPage3 = await site.get('/desk/new');
        const createForm3 = formByTestId(newPage3.body, 'create-form');
        if (createForm3) {
          const dupSlug = await site.submitForm(createForm3, {
            pageUrl: '/desk/new',
            fields: withFields(createForm3, { slug, title: 'verifier 重名 slug 草稿', body: '不应创建。', sourceNote: '依据：合成。' })
          });
          const rejected = dupSlug.status < 500 && (dupSlug.location.includes('/desk/new?error=') || dupSlug.body.includes('role="alert"'));
          check('重名 slug 被拒绝并提示', rejected, `status=${dupSlug.status} location=${dupSlug.location}`);
          const afterCount = Number(dbGet(dir, 'SELECT COUNT(*) AS n FROM corrections').n);
          check('重名 slug 未新增记录', afterCount === beforeCount, `before=${beforeCount} after=${afterCount}`);
        }
      }
    }
  ];
}