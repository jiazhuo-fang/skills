const CLASSICAL_POEM = /静夜思|春晓|登鹳雀楼|悯农|咏鹅|将进酒|唐诗|宋词|古诗|诗经|绝句|律诗|李白|杜甫|苏轼|王维|白居易|孟浩然|王之涣|李绅|骆宾王/;
const GENERIC_POEM = /^(古诗|唐诗|宋词|诗经|绝句|律诗)$/;
const ENGLISH_CUE = /英文|英语|english|english[- ]picture[- ]?book|英文绘本/i;
const CHINESE_CUE = /中文|汉语|普通话|国语|用中文/;
const PURE_CHINESE_CUE = /纯中文|只要中文|不要英语|不用英语|不要英文|不用英文/;
const BILINGUAL_CUE = /双语|中英|中英文|bilingual/i;
const TODDLER_CUE = /2\s*[-~到至]\s*3\s*岁|两岁|三岁|toddler|宝宝|幼儿|亲子/;
const CHILD_2_4_CUE = /2\s*[-~到至]\s*4\s*岁|两到四岁|2到4岁|四岁/;
const YOUNG_CHILD_CUE = /小朋友|孩子|儿童/;
const PLATFORM_CUE = /抖音|小红书|douyin|xiaohongshu|tiktok|平台成片|短视频/;
const CAREGIVER_CUE = /家长参考|亲子参考|不要发平台|不上屏/;
const CHILD_CUE = /孩子|儿童|小朋友|绘本|picture[- ]?book|kids?|children/i;
const RABBIT_CUE = /兔子|小兔|bunny|rabbit/i;
const FOX_CUE = /狐狸|fox/i;
const ADAPTATION_CUE = /改编|原诗|原文|根据.+写|根据.+做/;

export const POEM_CATALOG = {
  静夜思: { author: '李白', text: '床前明月光，疑是地上霜。举头望明月，低头思故乡。', imagery: '床、月光、地上霜、明月、故乡' },
  春晓: { author: '孟浩然', text: '春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。', imagery: '春晓、啼鸟、风雨、落花' },
  登鹳雀楼: { author: '王之涣', text: '白日依山尽，黄河入海流。欲穷千里目，更上一层楼。', imagery: '落日、山、黄河、高楼、远望' },
  悯农: { author: '李绅', text: '锄禾日当午，汗滴禾下土。谁知盘中餐，粒粒皆辛苦。', imagery: '烈日、锄禾、汗滴、盘中餐' },
  咏鹅: { author: '骆宾王', text: '鹅，鹅，鹅，曲项向天歌。白毛浮绿水，红掌拨清波。', imagery: '白鹅、绿水、红掌、清波' },
  将进酒: { author: '李白', text: '君不见，黄河之水天上来，奔流到海不复回。君不见，高堂明镜悲白发，朝如青丝暮成雪。人生得意须尽欢，莫使金樽空对月。天生我材必有用，千金散尽还复来。烹羊宰牛且为乐，会须一饮三百杯。岑夫子，丹丘生，将进酒，杯莫停。与君歌一曲，请君为我倾耳听。钟鼓馔玉不足贵，但愿长醉不复醒。古来圣贤皆寂寞，惟有饮者留其名。陈王昔时宴平乐，斗酒十千恣欢谑。主人何为言少钱，径须沽取对君酌。五花马，千金裘，呼儿将出换美酒，与尔同销万古愁。', imagery: '黄河、白发、金樽、明月、宴饮' },
};

function present(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasChinese(text) {
  return /[\u3400-\u9fff]/.test(text);
}

function namedPoemFrom(request) {
  const named = request.match(/静夜思|春晓|登鹳雀楼|悯农|咏鹅|将进酒/);
  return named ? named[0] : '';
}

function quotedTitle(request) {
  const quoted = request.match(/[「『《"]([^」』》"]+)[」』》"]/);
  return quoted ? quoted[1] : '';
}

function sourceWorkFrom(request) {
  const named = namedPoemFrom(request);
  if (named) return named;
  const quoted = quotedTitle(request);
  if (quoted && (CLASSICAL_POEM.test(request) || ADAPTATION_CUE.test(request) || POEM_CATALOG[quoted])) return quoted;
  return '';
}

function catalogEntry(title) {
  return title && POEM_CATALOG[title] ? POEM_CATALOG[title] : null;
}

export function missingRequirements(brief) {
  const missing = [];
  const profile = brief?.audience?.profile;
  const sourceTitle = brief?.requirements?.sourceWork?.title || brief?.sourceWork;
  if (!present(brief?.request) && !present(brief?.requirements?.theme) && !present(sourceTitle))
    missing.push('需要一个具体主题，或一部已点名的作品。');
  if (profile === 'classical-poem') {
    if (!present(sourceTitle) || GENERIC_POEM.test(sourceTitle))
      missing.push('古诗创作需要先点名具体作品，不能只写“古诗”。');
    if (!present(brief?.requirements?.sourceWork?.text))
      missing.push('写分镜前需要先记录该作品的原文。');
    if (!present(brief?.requirements?.sourceWork?.author))
      missing.push('写分镜前需要先记录作者。');
    if (!audienceAgeConfirmed(brief))
      missing.push('古诗创作需要先确认受众年龄，例如 2–4 岁小朋友、家庭共读，或其他明确年龄。');
  }
  return missing;
}

function audienceAgeConfirmed(brief) {
  const age = String(brief?.audience?.age || '').trim();
  if (!age || ['unspecified', 'child', 'general'].includes(age)) return false;
  return (brief?.userProvided || []).includes('audience') || /^(2-3|2-4|4-8|family)$/.test(age);
}

export function inferCreativeBrief(request, overrides = {}) {
  const text = String(request || '').trim();
  if (!text) throw new Error('Provide the user request before inferring a creative brief.');
  const inferred = [];
  const reasons = {};
  const userProvided = [];
  const sourceTitle = present(overrides.sourceWork) ? overrides.sourceWork.trim() : sourceWorkFrom(text);
  const quoted = quotedTitle(text);
  const theme = present(overrides.theme) ? overrides.theme.trim() : (sourceTitle || quoted || text);
  if (sourceTitle) {
    inferred.push('sourceWork');
    reasons.sourceWork = `从需求中识别到需要掌握的作品「${sourceTitle}」。`;
  } else if (quoted) {
    inferred.push('theme');
    reasons.theme = `「${quoted}」先按原创主题处理，不当成必须核对原文的改编作品。`;
  }

  let spoken = overrides.spokenLanguage;
  let captions = overrides.captionLanguage;
  let languageMode = overrides.languageMode;
  if (present(spoken) || present(languageMode)) {
    userProvided.push('language');
  } else if (PURE_CHINESE_CUE.test(text)) {
    spoken = 'zh-CN';
    captions = 'zh-CN';
    languageMode = 'source-language';
    inferred.push('language');
    reasons.language = '用户明确要求纯中文讲述，不加入英语短句。';
  } else if (CLASSICAL_POEM.test(text) || (sourceTitle && (CLASSICAL_POEM.test(sourceTitle) || POEM_CATALOG[sourceTitle]))) {
    spoken = 'zh-CN';
    captions = BILINGUAL_CUE.test(text) || ENGLISH_CUE.test(text) ? 'zh-CN+en' : 'zh-CN';
    languageMode = captions.includes('en') ? 'zh-source-with-english-gloss' : 'source-language';
    inferred.push('language');
    reasons.language = `「${sourceTitle || '古诗'}」属于中文古典文本，默认用中文讲述；只有用户明确要求英语或双语时才加入英文。`;
  } else if (ENGLISH_CUE.test(text) && (BILINGUAL_CUE.test(text) || hasChinese(text) || CHILD_CUE.test(text))) {
    spoken = 'en';
    captions = 'en+zh-CN';
    languageMode = 'english-with-chinese-captions';
    inferred.push('language');
    reasons.language = '需求明确提到英文或英文绘本，旁白用英语，字幕保留中文对照。';
  } else if (ENGLISH_CUE.test(text)) {
    spoken = 'en';
    captions = BILINGUAL_CUE.test(text) ? 'en+zh-CN' : 'en';
    languageMode = 'english';
    inferred.push('language');
    reasons.language = '需求以英语创作为主。';
  } else if (TODDLER_CUE.test(text)) {
    spoken = 'en';
    captions = 'zh-CN';
    languageMode = 'chinese-home-with-english-phrase';
    inferred.push('language');
    reasons.language = '中国 2–3 岁家庭默认中文为家庭语言，英语作为镜头里的附加短句；家长提示和字幕以中文为主。';
  } else if (CHINESE_CUE.test(text) || (hasChinese(text) && !ENGLISH_CUE.test(text))) {
    spoken = 'zh-CN';
    captions = BILINGUAL_CUE.test(text) ? 'zh-CN+en' : 'zh-CN';
    languageMode = captions.includes('en') ? 'chinese-with-english-captions' : 'source-language';
    inferred.push('language');
    reasons.language = '需求以上下文中文为主，且没有要求改成英文讲述。';
  } else {
    spoken = 'en';
    captions = 'en+zh-CN';
    languageMode = 'english-with-chinese-captions';
    inferred.push('language');
    reasons.language = '未指定语言时，沿用本 skill 的英文绘本默认，并保留中文字幕。';
  }

  let audienceAge = overrides.audienceAge;
  let audienceProfile = overrides.audienceProfile;
  if (present(audienceAge) || present(audienceProfile)) {
    userProvided.push('audience');
    if (!present(audienceProfile)) {
      if (TODDLER_CUE.test(text) || audienceAge === '2-3') audienceProfile = 'china-toddler-2-3';
      else if (CLASSICAL_POEM.test(text) || POEM_CATALOG[sourceTitle]) audienceProfile = 'classical-poem';
      else if (CHILD_CUE.test(text) || audienceAge === '2-4' || audienceAge === '4-8') audienceProfile = 'picturebook';
      else audienceProfile = 'illustrated-story';
    }
    if (!present(audienceAge)) {
      if (audienceProfile === 'china-toddler-2-3') audienceAge = '2-3';
      else if (CHILD_2_4_CUE.test(text)) audienceAge = '2-4';
      else if (audienceProfile === 'classical-poem') audienceAge = YOUNG_CHILD_CUE.test(text) ? 'child' : 'unspecified';
      else if (audienceProfile === 'picturebook') audienceAge = '4-8';
      else audienceAge = 'general';
    }
    reasons.audience = audienceProfile === 'classical-poem'
      ? `受众年龄已记录为 ${audienceAge}，古诗画面和动作按这个年龄段来写。`
      : `受众已记录为 ${audienceAge} / ${audienceProfile}。`;
  } else if (TODDLER_CUE.test(text)) {
    audienceAge = '2-3';
    audienceProfile = 'china-toddler-2-3';
    inferred.push('audience');
    reasons.audience = '需求指向中国 2–3 岁家庭，使用家长参考模式。';
  } else if (CHILD_2_4_CUE.test(text)) {
    audienceAge = '2-4';
    audienceProfile = (CLASSICAL_POEM.test(text) || POEM_CATALOG[sourceTitle]) ? 'classical-poem' : 'picturebook';
    inferred.push('audience');
    reasons.audience = '需求写明 2–4 岁小朋友，画面和动作要让这个年龄段直接看懂。';
  } else if (CLASSICAL_POEM.test(text) || POEM_CATALOG[sourceTitle]) {
    audienceAge = YOUNG_CHILD_CUE.test(text) ? 'child' : 'unspecified';
    audienceProfile = 'classical-poem';
    inferred.push('audience');
    reasons.audience = YOUNG_CHILD_CUE.test(text)
      ? '需求提到小朋友，但没有写明年龄，不能默认家庭共读。'
      : '古诗受众年龄未写明，不能默认套用家庭共读或低龄英语词表。';
  } else if (CHILD_CUE.test(text)) {
    audienceAge = '4-8';
    audienceProfile = 'picturebook';
    inferred.push('audience');
    reasons.audience = '需求是儿童绘本故事，默认 4–8 岁可理解的短场景。';
  } else {
    audienceAge = 'general';
    audienceProfile = 'illustrated-story';
    inferred.push('audience');
    reasons.audience = '未指定受众时，先按家庭向图像故事处理，并在审核页标明这一推断。';
  }

  let characterPreference = overrides.characterPreference;
  if (present(characterPreference)) {
    userProvided.push('characters');
  } else if (audienceProfile === 'classical-poem') {
    const imagery = catalogEntry(sourceTitle)?.imagery;
    characterPreference = imagery
      ? `以诗中意象为主：${imagery}。不另造抢戏的动物主角，除非用户要求。`
      : '以诗中人物和原意象为主，不另造抢戏的动物主角，除非用户要求。';
    inferred.push('characters');
    reasons.characters = '古诗画面应服从原诗意象。';
  } else if (RABBIT_CUE.test(text)) {
    characterPreference = '用户点名的兔子角色';
    inferred.push('characters');
    reasons.characters = '需求已经给出兔子主角。外形细节由模型提案，再请用户确认。';
  } else if (FOX_CUE.test(text)) {
    characterPreference = '用户点名的狐狸角色';
    inferred.push('characters');
    reasons.characters = '需求已经给出狐狸主角。外形细节由模型提案，再请用户确认。';
  } else {
    characterPreference = '用户未指定主角时，由模型拟定一个稳定原创角色，并在审核页确认。';
    inferred.push('characters');
    reasons.characters = '角色外形属于模型创作细节，不先向用户追问。';
  }

  const catalog = catalogEntry(sourceTitle);
  const sourceWorkRecord = {
    title: sourceTitle || null,
    author: present(overrides.sourceAuthor) ? overrides.sourceAuthor.trim() : catalog?.author || null,
    text: present(overrides.sourceText) ? overrides.sourceText.trim() : catalog?.text || null,
    imagery: present(overrides.sourceImagery) ? overrides.sourceImagery.trim() : catalog?.imagery || null,
  };
  if (catalog && !present(overrides.sourceText)) {
    inferred.push('sourceText');
    reasons.sourceText = `已载入《${sourceTitle}》的公开原文、作者和核心意象，供确认，不向用户追问是否已经核对。`;
  }

  const facts = present(overrides.background) ? overrides.background.trim() : '';
  if (present(overrides.background)) userProvided.push('background');
  const constraints = present(overrides.constraints) ? overrides.constraints.trim() : '';
  if (present(overrides.constraints)) userProvided.push('constraints');

  let deliveryMode = overrides.deliveryMode;
  if (present(deliveryMode)) {
    userProvided.push('delivery');
  } else if (audienceProfile === 'china-toddler-2-3' || CAREGIVER_CUE.test(text)) {
    deliveryMode = 'caregiver-reference';
    inferred.push('delivery');
    reasons.delivery = '低龄或家长参考需求默认不按平台成片包装，结尾停在故事结果和可带走的动作上。';
  } else if (PLATFORM_CUE.test(text)) {
    deliveryMode = 'platform-short';
    inferred.push('delivery');
    reasons.delivery = '需求点名了平台成片，开头要立刻能看懂，封面和标题单独确认。';
  } else {
    deliveryMode = 'family-picturebook';
    inferred.push('delivery');
    reasons.delivery = '未指定发布场景时，先按家庭绘本成片处理，并在审核页确认是否改成平台包装。';
  }

  const brief = {
    schemaVersion: 2,
    request: text,
    sourceWork: sourceTitle || null,
    language: { spoken, captions, mode: languageMode },
    audience: { age: audienceAge, profile: audienceProfile },
    characters: { preference: characterPreference },
    background: facts || null,
    deliveryMode,
    direction: {
      theme,
      language: { spoken, captions, mode: languageMode },
      audience: { age: audienceAge, profile: audienceProfile },
      namedProtagonist: RABBIT_CUE.test(text) || FOX_CUE.test(text) ? characterPreference : null,
      deliveryMode,
      tone: present(overrides.tone) ? overrides.tone.trim() : null,
    },
    requirements: {
      theme,
      sourceWork: sourceWorkRecord,
      facts: facts || null,
      constraints: constraints || null,
      audienceClass: audienceProfile,
    },
    proposals: {
      characterLook: null,
      visualBible: null,
      note: '角色外形、情节、分镜、成长点和包装细节由模型创作，放到剧本审核时确认。',
    },
    userProvided,
    inferred,
    reasons,
    openQuestions: [
      ...(audienceProfile === 'classical-poem' && (!sourceTitle || GENERIC_POEM.test(sourceTitle)) ? ['这首古诗具体是哪一篇？'] : []),
      ...(audienceProfile === 'classical-poem' && !audienceAgeConfirmed({ audience: { age: audienceAge }, userProvided }) ? ['这首诗给谁看？请确认受众年龄，例如 2–4 岁小朋友、家庭共读，或其他。'] : []),
      ...(!present(overrides.deliveryMode) && !PLATFORM_CUE.test(text) && audienceProfile !== 'china-toddler-2-3' ? [] : []),
    ],
    confirmed: false,
    note: '用户补充大方向。必须补齐的是主题或作品身份、改编原文和受众合同。细节由模型创作，再在审核页确认。',
  };
  brief.missingRequirements = missingRequirements(brief);
  brief.requirements.ready = brief.missingRequirements.length === 0;
  return brief;
}

export function briefSummary(brief) {
  return {
    request: brief.request,
    sourceWork: brief.sourceWork,
    spokenLanguage: brief.language?.spoken,
    captionLanguage: brief.language?.captions,
    audience: brief.audience,
    characters: brief.characters?.preference,
    deliveryMode: brief.deliveryMode || null,
    background: brief.background || brief.requirements?.facts || null,
    requirements: brief.requirements || null,
    missingRequirements: brief.missingRequirements || missingRequirements(brief),
    openQuestions: brief.openQuestions || [],
    inferred: brief.inferred || [],
    userProvided: brief.userProvided || [],
    reasons: brief.reasons || {},
    proposals: brief.proposals || null,
  };
}
