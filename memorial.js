/* =========================================================================
 * KuroCat Workshop — Top Stop Asian Hate Airplane Banner & Memorial Modal
 * Matches the official KuroCat homepage style and supports zh / en switching.
 * ========================================================================= */
(function () {
  const DISMISS_KEY = 'kuro-sky-dismissed';

  const CONTENT = {
    zh: {
      skyAria: '顶部公告：Stop Asian Hate · 停止对亚裔的仇恨 — 点击了解梁杰财（Jackie Liang）',
      skyText: 'Stop Asian Hate · 停止对亚裔的仇恨 — 点击了解梁杰财（Jackie Liang）',
      skyCta: '了解详情',
      skyCloseAria: '本次会话收起顶部公告',
      kicker: 'STOP ASIAN HATE · #JusticeForJacky',
      title: 'Stop Asian Hate · 记住梁杰财（Jackie Liang）',
      closeAria: '关闭梁杰财事迹与行动指南窗口',
      actionsTitle: '你可以做的事（可执行行动清单）',
      actionsSub: '理性关注、核实事实、用合法公开的渠道持续发声。',
      paragraphs: [
        '各位好。很感谢您注意到这段话并愿意花时间点进来了解。我想为您介绍一下梁杰财：',
        '梁杰财（Jackie Liang）先生来自中国广东，今年 42 岁，在一家纽约粤菜馆做厨师，尽管每天工作 11 个小时，空闲时间他依然会坚持学英语。怀揣着对未来的美好愿景，他用自己的身躯撑起了自己的家庭，是一名与你我一样普通但热爱生活的平凡人。',
        '美东时间11月25日晚9时30分左右，梁杰财如往常一样下班搭乘纽约D线地铁回家。车厢内空空荡荡，三名未成年“人”主动上前挑衅、辱骂并掀掉了他的帽子。梁杰财试图躲避冲突，在布鲁克林的汉密尔顿堡公园大道站提前下车。然而，其中两名少年紧追至站台将其打倒在地，对着已失去反抗能力的梁杰财拳打脚踢。监控录像显示，年龄最小的少年<strong>甚至跳起猛踩已经昏迷的梁杰财的头部和颈部</strong>，整个施暴过程不到1分钟。',
        '一个正值壮年，对生活抱有热爱和希望的生命就这样戛然而止了。',
        '更令人无法接受的是，那名跳起猛踩他头颈的施暴者，仅仅因为案发时差几天满13岁，按照纽约州法律只能在家庭法院受审，哪怕定罪，<strong>最高刑期也只有18个月</strong>。',
        '我想用我自己微薄的影响力，让更多人看到并关心这件事。我知道大家很多人肉身在国内，可能会觉得事情离自己还很遥远。我们常说“这只是远方的事”，但如果今天因为隔着太平洋就觉得事不关己，明天面对稍微远一点的城市、稍微陌生一点的群体，人就会习惯性地转过头去。对远方之恶的麻木，本质上是在一点点拉低整个世界对底线的容忍度。就像鲁迅先生曾经所说：<strong>“无穷的远方，无数的人们，都与我有关”</strong>。',
        '哪怕我们一辈子不出国，我们依然是普通人阶层里的一员，依然希望生活在一个“好人有好报、恶人有恶报”的世界里。当这种最朴素的秩序在地球的某个角落被公然砸碎，还试图用荒唐的条款轻轻揭过时，每一个还在认真生活的人，其实都很难真正置身事外。',
        '我们愤怒，我们发声，我们行动，这一切都是有用的。哪怕只是一次转发、让身边多一个人知道梁杰财的名字，都是在帮大洋彼岸的同胞撑腰，也是在守住我们自己心里的底线。',
      ],
      tracker: {
        badge: '置顶 · 实时追踪案件最新进展',
        title: 'Asian Lives Matter News 开源追踪站',
        desc: '持续汇总权威媒体报道、官方声明与庭审时间线。',
        cta: '查看实时追踪站',
        url: 'https://asianlivesmatter.news/',
      },
      steps: [
        {
          tag: '步骤 1',
          title: '参与线上联署与正式投诉（给司法系统施压）',
          links: [
            {
              title: 'Change.org 联署撤换克雷格·沃克法官',
              desc: '不限国籍，填姓名与邮箱即可提交',
              url: 'https://www.change.org/p/justice-for-jie-cai-liang-request-a-different-presiding-judge',
            },
            {
              title: '纽约州司法行为委员会在线投诉（cjc.ny.gov）',
              desc: '任何人可提交，无需律师或美国公民身份',
              url: 'https://cjc.ny.gov',
            },
          ],
        },
        {
          tag: '步骤 2',
          title: '盯紧关键节点与跨平台发声',
          descHtml: '关注 12 月 14 日听证会、司法行为委员会投诉受理与纽约州未成年重罪修法动向；在微博、小红书、X、Reddit 带 <span class="memorial-tag">#JusticeForJacky</span> 转发核实进展。',
        },
        {
          tag: '步骤 3',
          title: '认准唯一官方筹款渠道（严防骗局）',
          links: [
            {
              title: '官方 GoFundMe 筹款页面',
              desc: '发起人：表弟 Jiming Wu / 吴继明，支持 Visa / Mastercard',
              url: 'https://www.gofundme.com/f/help-liang-jiecais-family-after-the-brutal-brooklyn-subway',
            },
          ],
          warn: '谨防诈骗：切勿向微信群 / 抖音 / 小红书个人收款码或“代捐通道”转账。',
        },
        {
          tag: '步骤 4',
          title: '提醒身边的海外亲友',
          descHtml: '关心北美等地亲友，提醒深夜通勤安全：尽量结伴同行，候车时背靠墙壁远离铁轨，遇挑衅立即向人多处或列车司机室撤离。',
        },
      ],
    },
    en: {
      skyAria: 'Announcement: Stop Asian Hate — Click to read about Jackie Liang (梁杰财)',
      skyText: 'Stop Asian Hate — Click to read about Jackie Liang (梁杰财)',
      skyCta: 'Read more',
      skyCloseAria: 'Dismiss announcement for this session',
      kicker: 'STOP ASIAN HATE · #JusticeForJacky',
      title: 'Stop Asian Hate · Remember Jackie Liang (梁杰财)',
      closeAria: 'Close Jackie Liang memorial and action guide dialog',
      actionsTitle: 'What You Can Do',
      actionsSub: 'Stay informed, verify updates, and take lawful, meaningful action.',
      paragraphs: [
        'Hello everyone. Thank you for noticing this banner and taking a moment to read. I would like to tell you about Jackie Liang (梁杰财):',
        'Mr. Jackie Liang (Jie Cai Liang) came from Guangdong, China. At 42 years old, he worked as a chef at a Cantonese restaurant in New York. Even while working 11 hours a day, he still spent his spare time studying English. Holding on to hope for a better future, he carried his family on his shoulders — an ordinary person who loved life, just like you and me.',
        'Around 9:30 PM EST on November 25, Jackie was taking the New York D train home after work as usual. In a nearly empty subway car, three minors approached, provoked, verbally abused him, and knocked off his hat. Trying to avoid conflict, Jackie got off early at the Fort Hamilton Parkway station in Brooklyn. Two of the youths chased him onto the platform, knocked him to the ground, and repeatedly punched and kicked him while he could no longer defend himself. Surveillance footage showed the youngest assailant <strong>even leaping into the air to stomp on the unconscious Jackie’s head and neck</strong>. The entire assault lasted less than one minute.',
        'A life in its prime — full of love and hope for living — was cut short in an instant.',
        'Even harder to accept is that because the assailant who stomped on his head and neck was just days shy of turning 13 at the time of the attack, New York State law allows him to be tried only in Family Court — where even upon conviction, <strong>the maximum sentence is only 18 months</strong>.',
        'I want to use whatever small voice I have so that more people see and care about this case. I know many readers are far away and may feel this happened on the other side of the world. We often say “that’s just something far away,” yet if we look away today because of an ocean between us, tomorrow we grow used to turning away from a slightly nearer city or a slightly unfamiliar community. Growing numb to cruelty at a distance slowly lowers the whole world’s threshold for basic decency. As Lu Xun once wrote: <strong>“The endless distance and countless people all concern me.”</strong>',
        'Even if we never leave home our entire lives, we are still ordinary people who hope to live in a world where decency is protected and wrongdoing is held to account. When that most basic moral order is shattered in plain sight and brushed aside by an absurd loophole, no one who is trying to live an honest life can truly remain an outsider.',
        'Our outrage, our voices, and our actions matter. Even a single share — letting one more person remember Jackie Liang’s name — stands up for our community across the ocean and defends the moral bottom line we hold inside.',
      ],
      tracker: {
        badge: 'PINNED · LIVE CASE TRACKER',
        title: 'Asian Lives Matter News (Open-Source Tracker)',
        desc: 'Continuously aggregates verified news coverage, official statements, and court hearing timelines.',
        cta: 'Open Live Tracker',
        url: 'https://asianlivesmatter.news/',
      },
      steps: [
        {
          tag: 'Step 1',
          title: 'Sign the Petition & File an Official Complaint',
          links: [
            {
              title: 'Change.org Petition: Request a Different Presiding Judge (Judge Craig Walker)',
              desc: 'Open to all nationalities — only your name and email are required',
              url: 'https://www.change.org/p/justice-for-jie-cai-liang-request-a-different-presiding-judge',
            },
            {
              title: 'NY State Commission on Judicial Conduct Online Complaint (cjc.ny.gov)',
              desc: 'Anyone can submit — no attorney or U.S. citizenship required',
              url: 'https://cjc.ny.gov',
            },
          ],
        },
        {
          tag: 'Step 2',
          title: 'Follow Key Dates & Speak Out Across Platforms',
          descHtml: 'Watch the December 14 court hearing, the CJC complaint review, and New York juvenile felony reform proposals. Share verified updates on Weibo, Xiaohongshu, X, and Reddit using <span class="memorial-tag">#JusticeForJacky</span>.',
        },
        {
          tag: 'Step 3',
          title: 'Use Only the Official Fundraiser (Beware of Scams)',
          links: [
            {
              title: 'Official GoFundMe Campaign',
              desc: 'Organized by cousin Jiming Wu (吴继明) · Accepts Visa / Mastercard',
              url: 'https://www.gofundme.com/f/help-liang-jiecais-family-after-the-brutal-brooklyn-subway',
            },
          ],
          warn: 'Scam alert: Never send money to personal QR codes or unofficial “proxy donation” channels on WeChat, Douyin, or Xiaohongshu.',
        },
        {
          tag: 'Step 4',
          title: 'Check In on Loved Ones Overseas',
          descHtml: 'Reach out to family and friends in North America and elsewhere to remind them of late-night transit safety: travel with companions when possible, stand with your back to the wall away from the tracks, and move toward crowds or the train operator cab if provoked.',
        },
      ],
    },
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderLetterHtml(paragraphs) {
    const last = paragraphs.length - 1;
    return paragraphs
      .map((para, idx) => `<p${idx === last ? ' class="memorial-closing"' : ''}>${para}</p>`)
      .join('');
  }

  function renderActionsHtml(data) {
    const tr = data.tracker;
    const stepsHtml = data.steps
      .map((step) => {
        const descBlock = step.descHtml
          ? `<p class="memorial-step-desc">${step.descHtml}</p>`
          : '';
        const linksBlock = step.links
          ? `<div class="memorial-links">${step.links
              .map(
                (link) =>
                  `<a class="memorial-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">` +
                  `<span class="memorial-link-copy"><strong>${escapeHtml(link.title)}</strong><small>${escapeHtml(link.desc)}</small></span>` +
                  `<svg class="sky-icon sky-icon-xs memorial-link-ico" aria-hidden="true"><use href="#i-sky-out" /></svg>` +
                  `</a>`
              )
              .join('')}</div>`
          : '';
        const warnBlock = step.warn
          ? `<p class="memorial-warn">${escapeHtml(step.warn)}</p>`
          : '';
        return (
          `<li class="memorial-step">` +
          `<div class="memorial-step-head">` +
          `<span class="memorial-step-tag">${escapeHtml(step.tag)}</span>` +
          `<h5>${escapeHtml(step.title)}</h5>` +
          `</div>` +
          descBlock +
          linksBlock +
          warnBlock +
          `</li>`
        );
      })
      .join('');

    return (
      `<a class="memorial-tracker" href="${escapeHtml(tr.url)}" target="_blank" rel="noopener noreferrer">` +
      `<div class="memorial-tracker-main">` +
      `<span class="memorial-tracker-badge"><span class="memorial-live-dot" aria-hidden="true"></span>${escapeHtml(tr.badge)}</span>` +
      `<strong class="memorial-tracker-title">${escapeHtml(tr.title)}</strong>` +
      `<span class="memorial-tracker-desc">${escapeHtml(tr.desc)}</span>` +
      `</div>` +
      `<span class="memorial-tracker-cta"><span>${escapeHtml(tr.cta)}</span><svg class="sky-icon sky-icon-xs" aria-hidden="true"><use href="#i-sky-out" /></svg></span>` +
      `</a>` +
      `<ol class="memorial-steps">${stepsHtml}</ol>`
    );
  }

  let currentModalLang = 'zh';

  function getLang() {
    if (window.KuroI18n && window.KuroI18n.lang === 'en') return 'en';
    return document.documentElement.lang === 'en' ? 'en' : 'zh';
  }

  function applyBannerLocale(lang) {
    const resolved = lang === 'en' ? 'en' : 'zh';
    const data = CONTENT[resolved];
    const skyBar = document.getElementById('skyBar');
    if (!skyBar) return;
    skyBar.setAttribute('aria-label', data.skyAria);
    const lane = skyBar.querySelector('.sky-lane');
    if (lane) lane.setAttribute('aria-label', data.skyAria);
    skyBar.querySelectorAll('.sky-text').forEach((el) => {
      el.textContent = data.skyText;
    });
    const ctaLabel = skyBar.querySelector('.sky-cta-label');
    if (ctaLabel) ctaLabel.textContent = data.skyCta;
    const closeSky = document.getElementById('dismissSkyBar');
    if (closeSky) closeSky.setAttribute('aria-label', data.skyCloseAria);
  }

  function applyModalLocale(lang) {
    const resolved = lang === 'en' ? 'en' : 'zh';
    currentModalLang = resolved;
    const data = CONTENT[resolved];

    const memorialDlg = document.getElementById('memorialDialog');
    if (memorialDlg) {
      memorialDlg.setAttribute('lang', resolved === 'en' ? 'en' : 'zh-CN');
    }

    const langBtn = document.getElementById('memorialLangBtn');
    if (langBtn) {
      langBtn.dataset.activeLang = resolved;
      langBtn.setAttribute(
        'aria-label',
        resolved === 'en' ? '切换弹窗阅读语言为中文' : 'Switch dialog reading language to English'
      );
      langBtn.querySelectorAll('[data-lang-opt]').forEach((opt) => {
        opt.classList.toggle('is-active', opt.dataset.langOpt === resolved);
      });
    }

    const kickerText = document.getElementById('memorialKickerText');
    if (kickerText) kickerText.textContent = data.kicker;
    const titleEl = document.getElementById('memorialTitle');
    if (titleEl) titleEl.textContent = data.title;
    const closeBtn = document.getElementById('closeMemorialBtn');
    if (closeBtn) closeBtn.setAttribute('aria-label', data.closeAria);

    const letterEl = document.getElementById('memorialLetter');
    if (letterEl) letterEl.innerHTML = renderLetterHtml(data.paragraphs);

    const actionsTitle = document.getElementById('memorialActionsTitle');
    if (actionsTitle) actionsTitle.textContent = data.actionsTitle;
    const actionsSub = document.getElementById('memorialActionsSub');
    if (actionsSub) actionsSub.textContent = data.actionsSub;
    const actionsContent = document.getElementById('memorialActionsContent');
    if (actionsContent) actionsContent.innerHTML = renderActionsHtml(data);
  }

  function applyLocale(lang) {
    const resolved = lang === 'en' ? 'en' : 'zh';
    applyBannerLocale(resolved);
    applyModalLocale(resolved);
  }

  function init() {
    const memorialDlg = document.getElementById('memorialDialog');
    const memorialBody = document.getElementById('memorialBody');
    const closeMemorialBtn = document.getElementById('closeMemorialBtn');
    const memorialLangBtn = document.getElementById('memorialLangBtn');
    const dismissSkyBtn = document.getElementById('dismissSkyBar');
    let lastTrigger = null;

    function isMemorialOpen() {
      return Boolean(memorialDlg && (memorialDlg.open || memorialDlg.hasAttribute('open')));
    }

    function openMemorial(triggerEl) {
      if (!memorialDlg) return;
      lastTrigger = triggerEl || document.activeElement;
      applyModalLocale(getLang());
      if (memorialBody) memorialBody.scrollTop = 0;
      if (typeof memorialDlg.showModal === 'function') {
        if (!memorialDlg.open) memorialDlg.showModal();
      } else {
        memorialDlg.setAttribute('open', '');
      }
    }

    function closeMemorial() {
      if (!memorialDlg || !isMemorialOpen()) return;
      if (typeof memorialDlg.close === 'function') {
        memorialDlg.close();
      } else {
        memorialDlg.removeAttribute('open');
      }
      if (lastTrigger && typeof lastTrigger.focus === 'function' && document.contains(lastTrigger)) {
        try {
          lastTrigger.focus();
        } catch (_) {}
      }
    }

    document.querySelectorAll('[data-open-memorial]').forEach((btn) => {
      btn.addEventListener('click', () => openMemorial(btn));
    });

    if (memorialLangBtn) {
      memorialLangBtn.addEventListener('click', () => {
        applyModalLocale(currentModalLang === 'en' ? 'zh' : 'en');
      });
    }

    if (closeMemorialBtn) {
      closeMemorialBtn.addEventListener('click', closeMemorial);
    }

    if (memorialDlg) {
      memorialDlg.addEventListener('click', (e) => {
        if (e.target === memorialDlg) closeMemorial();
      });
    }

    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && isMemorialOpen()) {
          e.preventDefault();
          e.stopImmediatePropagation();
          closeMemorial();
        }
      },
      true
    );

    if (dismissSkyBtn) {
      dismissSkyBtn.addEventListener('click', () => {
        document.documentElement.classList.add('sky-dismissed');
        try {
          sessionStorage.setItem(DISMISS_KEY, '1');
        } catch (_) {}
      });
    }

    applyLocale(getLang());
    window.addEventListener('kurocat:langchange', (e) => {
      const lang = e && e.detail && e.detail.lang ? e.detail.lang : getLang();
      applyLocale(lang);
    });

    window.KuroMemorial = {
      open: openMemorial,
      close: closeMemorial,
      isOpen: isMemorialOpen,
      applyLocale,
      applyModalLocale,
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
