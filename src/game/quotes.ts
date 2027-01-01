/**
 * Reading Atlas — Curated Public-Domain Classics Catalog (Milestone 2 → Discovery Loop v3).
 *
 * 28 public-domain passages across four thematic collections:
 *   stoic · east-asia · literature · philosophy
 *
 * The twelve original Milestone 2 entries keep their exact `id`, English text,
 * Korean translation and source strings so every existing `reading_atlas_journal_v1`
 * quote entry continues to resolve without migration. Sixteen new pre-1929 public-domain
 * works were appended after them (classics only; translations cited in `source`).
 */
export type CollectionId = 'stoic' | 'east-asia' | 'literature' | 'philosophy';
export type CollectionFilter = 'all' | CollectionId;

export interface CollectionMeta {
  id: CollectionId;
  /** English collection title (editorial). */
  label: string;
  /** Korean collection title. */
  labelKo: string;
  /** Short Korean tab label. */
  tabKo: string;
  blurb: string;
  blurbKo: string;
  /** Spine label printed on the shelf / used as a breadcrumb root. */
  shelfLabel: string;
}

export const COLLECTIONS: CollectionMeta[] = [
  {
    id: 'stoic',
    label: 'Stoic Discipline',
    labelKo: '스토아의 서가',
    tabKo: '스토아',
    blurb: 'Meditations and letters on what is ours to choose.',
    blurbKo: '내 것과 내 것이 아닌 것을 가르는 오래된 훈련 — 명상록과 편지들.',
    shelfLabel: 'Stoic Shelf'
  },
  {
    id: 'east-asia',
    label: 'Eastern Classics',
    labelKo: '동양 고전 서가',
    tabKo: '동양',
    blurb: 'Confucian, Daoist and haiku voices on learning and quiet.',
    blurbKo: '배움과 고요에 관한 논어, 도덕경, 장자와 하이쿠.',
    shelfLabel: 'Eastern Shelf'
  },
  {
    id: 'literature',
    label: 'World Literature',
    labelKo: '세계 문학 서가',
    tabKo: '문학',
    blurb: 'Opening lines and quiet lines from the world novel & poem.',
    blurbKo: '세계 문학의 첫 문장과 오래 남는 문장들.',
    shelfLabel: 'Literature Shelf'
  },
  {
    id: 'philosophy',
    label: 'Philosophy & Essays',
    labelKo: '철학과 수상 서가',
    tabKo: '철학',
    blurb: 'Classical, rationalist and essayist thought on the examined life.',
    blurbKo: '고전 철학부터 수상·팡세까지, 삶을 묻는 생각들.',
    shelfLabel: 'Philosophy Shelf'
  }
];

export interface ReflectionPrompt {
  ko: string;
  en: string;
}

export interface ClassicPassage {
  id: string;
  author: string;
  authorKo: string;
  /** English title of the work (brief's `title` EN). */
  work: string;
  /** Korean title of the work (brief's `title` KO). */
  workKo: string;
  /** Book / chapter / proposition within the work. */
  locator: string;
  /** Short era + date kicker shown in the reader meta row. */
  era: string;
  en: string;
  ko: string;
  /** Curator's reading note in Korean. */
  note: string;
  /** English translation credit (public domain). */
  source: string;
  /** Year of the work (negative = BCE). */
  year: number;
  /** Thematic collection the book sits on. */
  collection: CollectionId;
  /** Shelf label printed on the book's spine (collection + slot). */
  shelfLabel: string;
  /** One reflection question shown in the reader and MY STUDY. */
  reflectionPrompt: ReflectionPrompt;
}

export const QUOTES: ClassicPassage[] = [
  /* ------------------------------------------------------------------ */
  /* Milestone 2 originals — ids, text and sources unchanged            */
  /* ------------------------------------------------------------------ */
  {
    id: 'aurelius-iv-7',
    author: 'Marcus Aurelius',
    authorKo: '마르쿠스 아우렐리우스',
    work: 'Meditations',
    workKo: '명상록',
    locator: 'Book IV · §7',
    era: 'STOIC · c. 180 CE',
    en: "Take away thy opinion, and then there is taken away the complaint, 'I have been harmed.' Take away the complaint, 'I have been harmed,' and the harm is taken away.",
    ko: '네 의견을 거두어 내면 ‘나는 상처받았다’는 불평도 사라진다. ‘나는 상처받았다’는 불평을 거두어 내면 그 상처 역시 사라진다.',
    note: '상처를 키우는 것은 사건이 아니라 사건을 해석하는 판단이라는 스토아의 가르침. 같은 문장이 두 번 반복되며 마음을 천천히 가라앉힙니다.',
    source: 'George Long translation, 1862 · Public Domain',
    year: 180,
    collection: 'stoic',
    shelfLabel: 'Stoic Shelf · S1',
    reflectionPrompt: {
      ko: '오늘 나를 상처받았다고 느끼게 한 것은 사건 자체일까, 그 사건에 내가 붙인 해석일까?',
      en: 'What wounded me today — the event itself, or the judgement I laid over it?'
    }
  },
  {
    id: 'seneca-ep-2',
    author: 'Seneca',
    authorKo: '세네카',
    work: 'Moral Letters to Lucilius',
    workKo: '루킬리우스에게 보내는 편지',
    locator: 'Letter II · §6',
    era: 'STOIC · c. 65 CE',
    en: 'It is not the man who has too little, but the man who craves more, that is poor.',
    ko: '가진 것이 적은 사람이 아니라, 더 가지려 욕망하는 사람이 가난하다.',
    note: '가난을 소유의 크기가 아니라 욕망의 크기로 다시 정의하는 한 문장. 서가 앞에서 오늘의 ‘충분함’을 가늠해 봅니다.',
    source: 'Richard M. Gummere translation, 1917 · Public Domain',
    year: 65,
    collection: 'stoic',
    shelfLabel: 'Stoic Shelf · S2',
    reflectionPrompt: {
      ko: '지금 나에게 ‘충분함’은 어디까지일까? 더 가지려는 마음이 가난을 만들고 있지는 않을까?',
      en: 'Where does “enough” lie for me today — and is wanting more what makes me poor?'
    }
  },
  {
    id: 'epictetus-ench-5',
    author: 'Epictetus',
    authorKo: '에픽테토스',
    work: 'Enchiridion',
    workKo: '엥키레이디온',
    locator: 'Chapter V',
    era: 'STOIC · c. 125 CE',
    en: 'Men are disturbed not by things, but by the views which they take of them.',
    ko: '사람들을 흔드는 것은 사물이 아니라, 사물에 대해 품는 생각이다.',
    note: '같은 서가, 같은 빗소리도 어떤 시선으로 읽느냐에 따라 전혀 다른 하루가 됩니다.',
    source: 'Elizabeth Carter translation, 1758 · Public Domain',
    year: 125,
    collection: 'stoic',
    shelfLabel: 'Stoic Shelf · S3',
    reflectionPrompt: {
      ko: '오늘 나를 흔든 일을 다른 시선으로 옮겨 보면 어떻게 읽힐까?',
      en: 'If I looked at what unsettled me from another angle, how would it read?'
    }
  },
  {
    id: 'plato-republic-2',
    author: 'Plato',
    authorKo: '플라톤',
    work: 'Republic',
    workKo: '국가',
    locator: 'Book II · 377a',
    era: 'CLASSICAL · c. 375 BCE',
    en: 'The beginning is the most important part of the work.',
    ko: '모든 일에서 시작이 가장 중요하다.',
    note: '『국가』 2권에서 교육의 첫걸음을 논하며 나오는 문장. 오늘 펼친 첫 페이지가 바로 그 시작입니다.',
    source: 'Benjamin Jowett translation, 1871 · Public Domain',
    year: -375,
    collection: 'philosophy',
    shelfLabel: 'Philosophy Shelf · P1',
    reflectionPrompt: {
      ko: '오늘 내가 새로 시작하는 일의 ‘첫걸음’은 무엇인가?',
      en: 'What is the first step of the work I begin today?'
    }
  },
  {
    id: 'aristotle-metaphysics-1',
    author: 'Aristotle',
    authorKo: '아리스토텔레스',
    work: 'Metaphysics',
    workKo: '형이상학',
    locator: 'Book I · 980a',
    era: 'CLASSICAL · c. 350 BCE',
    en: 'All men by nature desire to know.',
    ko: '인간은 본성상 알고자 한다.',
    note: '『형이상학』의 첫 문장. 지식을 향한 욕구가 인간의 가장 자연스러운 본성이라고 말합니다.',
    source: 'W. D. Ross translation, 1908 · Public Domain',
    year: -350,
    collection: 'philosophy',
    shelfLabel: 'Philosophy Shelf · P2',
    reflectionPrompt: {
      ko: '최근에 궁금해서 견디기 어려웠던 것은 무엇이었나?',
      en: 'What have I lately been unable to stop wanting to understand?'
    }
  },
  {
    id: 'spinoza-ethics-4',
    author: 'Spinoza',
    authorKo: '스피노자',
    work: 'Ethics',
    workKo: '에티카',
    locator: 'Part IV · Proposition LXVII',
    era: 'RATIONALIST · 1677',
    en: 'A free man thinks of nothing less than of death, and his wisdom is a meditation on life, not on death.',
    ko: '자유로운 사람은 죽음보다 다른 어떤 것도 덜 생각하며, 그의 지혜는 죽음이 아니라 삶에 대한 명상이다.',
    note: '삶을 준비하는 방식으로 철학을 읽는 문장. 사색 타이머를 켜고 생각을 삶 쪽으로 돌려 봅니다.',
    source: 'R. H. M. Elwes translation, 1883 · Public Domain',
    year: 1677,
    collection: 'philosophy',
    shelfLabel: 'Philosophy Shelf · P3',
    reflectionPrompt: {
      ko: '오늘의 지혜를 ‘죽음’이 아니라 ‘삶’을 향한 명상으로 바꿔 쓴다면 어떤 문장이 될까?',
      en: 'If today’s wisdom turned from death toward life, what sentence would it become?'
    }
  },
  {
    id: 'montaigne-solitude',
    author: 'Michel de Montaigne',
    authorKo: '미셸 드 몽테뉴',
    work: 'Essays',
    workKo: '수상록',
    locator: 'Book I · Ch. 39 “Of Solitude”',
    era: 'RENAISSANCE · 1580',
    en: 'We must reserve a back-shop, all our own, entirely free, wherein to establish our true liberty and principal retreat and solitude.',
    ko: '우리는 오직 우리만의, 완전히 자유로운 뒷방 하나를 남겨 두어야 한다. 그곳에서 참된 자유와 주된 은둔, 고독을 세울 수 있다.',
    note: '세상에 다 내어 주지 않는 ‘뒷방’ 하나를 마음에 두라는 말. 이 서재가 바로 그런 곳이기를 바랍니다.',
    source: 'Charles Cotton translation, rev. W. C. Hazlitt, 1877 · Public Domain',
    year: 1580,
    collection: 'philosophy',
    shelfLabel: 'Philosophy Shelf · P4',
    reflectionPrompt: {
      ko: '나만의 ‘뒷방’ — 아무에게도 내주지 않는 시간과 자리는 어디인가?',
      en: 'Where is the back-shop I keep entirely for myself?'
    }
  },
  {
    id: 'thoreau-walden',
    author: 'Henry David Thoreau',
    authorKo: '헨리 데이비드 소로',
    work: 'Walden',
    workKo: '월든',
    locator: '“Where I Lived, and What I Lived For”',
    era: 'TRANSCENDENTAL · 1854',
    en: 'I went to the woods because I wished to live deliberately, to front only the essential facts of life, and see if I could not learn what it had to teach, and not, when I came to die, discover that I had not lived.',
    ko: '나는 치열하게, 오직 삶의 본질적인 사실만 마주하며 살고 싶어서 숲으로 갔다. 삶이 가르쳐 줄 것을 배울 수 있는지, 그리고 죽음에 이르렀을 때 내가 살지 못했음을 깨닫지 않기 위해서였다.',
    note: '소로가 숲으로 간 이유는 도피가 아니라 ‘본질만 남기기’였습니다. 오늘의 책상 위에서 그 본질을 찾아봅니다.',
    source: 'Walden, 1854 · Public Domain',
    year: 1854,
    collection: 'literature',
    shelfLabel: 'Literature Shelf · L1',
    reflectionPrompt: {
      ko: '오늘 삶의 ‘본질적인 사실’ 한 가지를 꼽는다면 무엇일까?',
      en: 'What is one essential fact of life I want to face today?'
    }
  },
  {
    id: 'bacon-of-studies',
    author: 'Francis Bacon',
    authorKo: '프랜시스 베이컨',
    work: 'Essays',
    workKo: '수상록',
    locator: '“Of Studies”',
    era: 'ENLIGHTENMENT · 1597 / 1625',
    en: 'Reading maketh a full man; conference a ready man; and writing an exact man.',
    ko: '독서는 사람을 충만하게 하고, 대화는 사람을 민첩하게 하며, 글쓰기는 사람을 정확하게 한다.',
    note: '읽고, 나누고, 쓰라던 400년 전의 조언. 문장 도감과 여백 노트가 바로 그 ‘쓰기’의 자리입니다.',
    source: 'Essays, 1625 edition · Public Domain',
    year: 1625,
    collection: 'philosophy',
    shelfLabel: 'Philosophy Shelf · P5',
    reflectionPrompt: {
      ko: '오늘 읽은 것으로 무엇을 썼는가? 읽기–대화–쓰기의 순환에서 지금 나는 어디에 있나?',
      en: 'What have I written from what I read — where am I in the reading–conversation–writing loop?'
    }
  },
  {
    id: 'confucius-analects-7',
    author: 'Confucius',
    authorKo: '공자',
    work: 'Analects',
    workKo: '논어',
    locator: 'Book VII · Ch. XXII',
    era: 'EASTERN · c. 5th c. BCE',
    en: 'When I walk along with two others, they may serve me as my teachers. I will select their good qualities and follow them, their bad qualities and avoid them.',
    ko: '세 사람이 길을 가면 그 가운데 반드시 나의 스승이 있다. 좋은 점을 골라 따르고, 좋지 않은 점을 보고 스스로를 고친다.',
    note: '논어 「술이편」의 유명한 구절. 온전히 옮기면 ‘함께 걷는 이들 모두가 나의 스승’이라는 뜻입니다.',
    source: 'James Legge translation, 1893 · Public Domain',
    year: -500,
    collection: 'east-asia',
    shelfLabel: 'Eastern Shelf · E1',
    reflectionPrompt: {
      ko: '오늘 곁에 있는 사람에게서 배울 좋은 점 하나는 무엇인가?',
      en: 'What good quality can I learn today from someone beside me?'
    }
  },
  {
    id: 'laozi-tao-64',
    author: 'Laozi',
    authorKo: '노자',
    work: 'Tao Te Ching',
    workKo: '도덕경',
    locator: 'Chapter LXIV',
    era: 'EASTERN · c. 4th c. BCE',
    en: 'The journey of a thousand li commences with a single step.',
    ko: '천 리 길도 한 걸음에서 시작된다.',
    note: '‘아름드리 나무도 터럭 끝에서 생긴다’는 구절로 이어지는 도덕경 64장. 오늘의 한 걸음을 가볍게 내디뎌 봅니다.',
    source: 'James Legge translation, 1891 · Public Domain',
    year: -300,
    collection: 'east-asia',
    shelfLabel: 'Eastern Shelf · E2',
    reflectionPrompt: {
      ko: '지금 내 앞의 천 리 길을 이루는 ‘한 걸음’은 무엇인가?',
      en: 'What is the single step that begins my thousand-li journey today?'
    }
  },
  {
    id: 'emerson-self-reliance',
    author: 'Ralph Waldo Emerson',
    authorKo: '랠프 월도 에머슨',
    work: 'Essays: Self-Reliance',
    workKo: '자립',
    locator: '1841',
    era: 'TRANSCENDENTAL · 1841',
    en: 'Trust thyself: every heart vibrates to that iron string.',
    ko: '스스로를 믿으라. 모든 심장은 그 쇠줄에 울린다.',
    note: '자기 안의 목소리를 신뢰하라는 에머슨의 선언. 조용히 앉아 자신의 리듬을 믿어 봅니다.',
    source: 'Essays: First Series, 1841 · Public Domain',
    year: 1841,
    collection: 'philosophy',
    shelfLabel: 'Philosophy Shelf · P6',
    reflectionPrompt: {
      ko: '스스로를 믿지 못하게 막는 가장 큰 소리는 무엇인가?',
      en: 'What loudest voice keeps me from trusting myself?'
    }
  },

  /* ------------------------------------------------------------------ */
  /* Discovery Loop additions — 16 pre-1929 public-domain classics      */
  /* ------------------------------------------------------------------ */
  {
    id: 'aurelius-v-16',
    author: 'Marcus Aurelius',
    authorKo: '마르쿠스 아우렐리우스',
    work: 'Meditations',
    workKo: '명상록',
    locator: 'Book V · §16',
    era: 'STOIC · c. 180 CE',
    en: 'Such as are thy habitual thoughts, such also will be the character of thy mind; for the soul is dyed by the thoughts.',
    ko: '네가 늘 품는 생각이 그대 마음의 성격을 이룬다. 영혼은 생각으로 물드니까.',
    note: '마음은 생각이라는 염료에 서서히 물든다는 『명상록』 5권의 문장. 하루의 생각이 한 사람의 색을 바꿉니다.',
    source: 'George Long translation, 1862 · Public Domain',
    year: 180,
    collection: 'stoic',
    shelfLabel: 'Stoic Shelf · S4',
    reflectionPrompt: {
      ko: '오늘 하루 내 마음을 물들이고 있는 생각은 어떤 색인가?',
      en: 'What colour is the thought dyeing my mind today?'
    }
  },
  {
    id: 'seneca-ep-1',
    author: 'Seneca',
    authorKo: '세네카',
    work: 'Moral Letters to Lucilius',
    workKo: '루킬리우스에게 보내는 편지',
    locator: 'Letter I · §3',
    era: 'STOIC · c. 65 CE',
    en: 'Nothing, Lucilius, is ours, except time.',
    ko: '루킬리우스여, 시간 외에는 우리의 것이라 할 만한 것이 아무것도 없다.',
    note: '첫 번째 편지의 주제는 ‘시간을 아끼는 일’. 흘러가 버리는 시간만이 유일하게 내 소유라는 말로 편지가 시작됩니다.',
    source: 'Richard M. Gummere translation, 1917 · Public Domain',
    year: 65,
    collection: 'stoic',
    shelfLabel: 'Stoic Shelf · S5',
    reflectionPrompt: {
      ko: '오늘 내가 정말 내 것으로 쓴 시간은 몇 분이었을까?',
      en: 'How many minutes today were truly mine to keep?'
    }
  },
  {
    id: 'epictetus-ench-1',
    author: 'Epictetus',
    authorKo: '에픽테토스',
    work: 'Enchiridion',
    workKo: '엥키레이디온',
    locator: 'Chapter I',
    era: 'STOIC · c. 125 CE',
    en: 'Of things some are in our power, and others are not.',
    ko: '어떤 것들은 우리의 힘 안에 있고, 또 어떤 것들은 우리의 힘 밖에 있다.',
    note: '『엥키레이디온』의 첫 문장이자 스토아 철학의 출발점. 이 한 줄을 기준으로 걱정의 목록을 둘로 나눠 봅니다.',
    source: 'George Long translation, 1877 · Public Domain',
    year: 125,
    collection: 'stoic',
    shelfLabel: 'Stoic Shelf · S6',
    reflectionPrompt: {
      ko: '지금 나를 붙잡고 있는 걱정 중 내 힘 안에 있는 것은 무엇인가?',
      en: 'Of what holds me now, what actually lies within my power?'
    }
  },
  {
    id: 'epictetus-ench-8',
    author: 'Epictetus',
    authorKo: '에픽테토스',
    work: 'Enchiridion',
    workKo: '엥키레이디온',
    locator: 'Chapter VIII',
    era: 'STOIC · c. 125 CE',
    en: 'Seek not that the things which happen should happen as you wish; but wish the things which happen to be as they are, and you will have a tranquil flow of life.',
    ko: '일어나는 일들이 네 바람대로 일어나기를 바라지 말고, 일어난 그대로를 바라라. 그러면 삶이 고요히 흐를 것이다.',
    note: '‘바람대로’ 대신 ‘일어난 그대로’를 바라는 연습. 세상이 아니라 내 소원을 고쳐 쓸 때 마음이 조용해집니다.',
    source: 'George Long translation, 1877 · Public Domain',
    year: 125,
    collection: 'stoic',
    shelfLabel: 'Stoic Shelf · S7',
    reflectionPrompt: {
      ko: '오늘 내가 ‘바람대로’ 되기를 고집한 일 하나는 무엇인가?',
      en: 'What did I insist must go “as I wish” today?'
    }
  },
  {
    id: 'confucius-analects-1',
    author: 'Confucius',
    authorKo: '공자',
    work: 'Analects',
    workKo: '논어',
    locator: 'Book I · Ch. I',
    era: 'EASTERN · c. 5th c. BCE',
    en: 'Is it not pleasant to learn with a constant perseverance and application?',
    ko: '배우고 때때로 익히면 또한 기쁘지 아니한가.',
    note: '『논어』 첫 장 「학이」의 첫 구절. 배움의 기쁨을 오늘의 언어로 다시 꺼내 봅니다.',
    source: 'James Legge translation, 1893 · Public Domain',
    year: -500,
    collection: 'east-asia',
    shelfLabel: 'Eastern Shelf · E3',
    reflectionPrompt: {
      ko: '오늘 익혀서 기쁨이 된 배움은 무엇이었나?',
      en: 'What did I learn today that turned into pleasure?'
    }
  },
  {
    id: 'confucius-analects-15',
    author: 'Confucius',
    authorKo: '공자',
    work: 'Analects',
    workKo: '논어',
    locator: 'Book XV · Ch. XXIII',
    era: 'EASTERN · c. 5th c. BCE',
    en: 'What you do not want done to yourself, do not do to others.',
    ko: '자기가 하고 싶지 않은 일을 남에게 베풀지 말라.',
    note: '『논어』 「위령공」편의 ‘서(恕)’ — 평생 지킬 한마디로 꼽힌 구절입니다.',
    source: 'James Legge translation, 1893 · Public Domain',
    year: -500,
    collection: 'east-asia',
    shelfLabel: 'Eastern Shelf · E4',
    reflectionPrompt: {
      ko: '오늘 내가 남에게 한 행동 중에서 내가 받고 싶지 않을 것은 무엇이었나?',
      en: 'What did I do to another today that I would not want done to me?'
    }
  },
  {
    id: 'laozi-tao-33',
    author: 'Laozi',
    authorKo: '노자',
    work: 'Tao Te Ching',
    workKo: '도덕경',
    locator: 'Chapter XXXIII',
    era: 'EASTERN · c. 4th c. BCE',
    en: 'He who knows other men is discerning; he who knows himself is intelligent. He who overcomes others is strong; he who overcomes himself is mighty.',
    ko: '남을 아는 것은 지혜롭고, 자신을 아는 것은 밝다. 남을 이기는 것은 힘이 있고, 자신을 이기는 것은 강하다.',
    note: '도덕경 33장. ‘남을 이기는 힘’보다 ‘자기를 이기는 힘’을 높이 두는 문장입니다.',
    source: 'James Legge translation, 1891 · Public Domain',
    year: -300,
    collection: 'east-asia',
    shelfLabel: 'Eastern Shelf · E5',
    reflectionPrompt: {
      ko: '오늘 나 자신에게서 이겨야 할 가장 작은 습관은 무엇인가?',
      en: 'What smallest habit of my own do I need to overcome today?'
    }
  },
  {
    id: 'zhuangzi-butterfly',
    author: 'Zhuangzi',
    authorKo: '장자',
    work: 'Zhuangzi',
    workKo: '장자',
    locator: 'Book II · The Adjustment of Controversies',
    era: 'EASTERN · c. 4th c. BCE',
    en: 'Formerly, I, Kwang Kâu, dreamt that I was a butterfly, a butterfly flying about, feeling that it was enjoying itself. I did not know that it was Kâu. Suddenly I woke, and was myself again, the veritable Kâu.',
    ko: '전에 나는 나비가 되어 즐겁게 나는 꿈을 꾸었다. 내가 나비인 줄 알았는데 문득 깨어 보니 다시 나였다.',
    note: '장자가 꿈과 깸의 경계를 묻는 ‘호접지몽’의 대목. 확실하다고 여기는 것이 얼마나 쉽게 뒤집히는지 돌아봅니다.',
    source: 'James Legge translation, 1891 · Public Domain',
    year: -300,
    collection: 'east-asia',
    shelfLabel: 'Eastern Shelf · E6',
    reflectionPrompt: {
      ko: '지금 내가 ‘당연하다’고 여기는 것 하나가 혹시 꿈처럼 뒤집힐 수 있을까?',
      en: 'Which certainty of mine might, like a dream, turn out to be otherwise?'
    }
  },
  {
    id: 'basho-old-pond',
    author: 'Matsuo Bashō',
    authorKo: '마쓰오 바쇼',
    work: 'Old Pond (Haiku)',
    workKo: '오래된 연못 (하이쿠)',
    locator: '1686',
    era: 'EDO · 1686',
    en: 'The old pond, aye! and the sound of a frog leaping into the water.',
    ko: '오래된 연못 — 개구리 뛰어드는 물소리.',
    note: '바쇼의 가장 유명한 하이쿠. 낯선 소리 하나가 고요한 연못과 시간을 순간적으로 깨웁니다.',
    source: 'Basil Hall Chamberlain, Japanese Poetry, 1910 · Public Domain',
    year: 1686,
    collection: 'east-asia',
    shelfLabel: 'Eastern Shelf · E7',
    reflectionPrompt: {
      ko: '오늘의 고요함 속에 ‘풍덩’하고 뛰어든 작은 소리는 무엇이었나?',
      en: 'What small splash broke the quiet of my day?'
    }
  },
  {
    id: 'pascal-pensees-277',
    author: 'Blaise Pascal',
    authorKo: '블레즈 파스칼',
    work: 'Pensées',
    workKo: '팡세',
    locator: 'Section IV · §277',
    era: 'RATIONALIST · 1669',
    en: 'The heart has its reasons, which reason does not know.',
    ko: '마음에는 이성도 알지 못하는 저 나름의 이유가 있다.',
    note: '『팡세』 277번 단상. 논리로 다 설명되지 않는 마음의 질서를 인정하는 한 문장입니다.',
    source: 'W. F. Trotter translation, 1910 · Public Domain',
    year: 1669,
    collection: 'philosophy',
    shelfLabel: 'Philosophy Shelf · P7',
    reflectionPrompt: {
      ko: '최근에 이유 없이 마음이 기뻤거나 슬펐던 일은 무엇이었나?',
      en: 'What lately moved my heart for reasons I could not explain?'
    }
  },
  {
    id: 'tolstoy-anna-karenina',
    author: 'Leo Tolstoy',
    authorKo: '레프 톨스토이',
    work: 'Anna Karenina',
    workKo: '안나 카레니나',
    locator: 'Part One · Ch. 1',
    era: 'RUSSIAN REALISM · 1878',
    en: 'Happy families are all alike; every unhappy family is unhappy in its own way.',
    ko: '행복한 가정은 모두 비슷하지만, 불행한 가정은 저마다의 방식으로 불행하다.',
    note: '『안나 카레니나』의 첫 문장. 한 가족의 이야기를 열면서 동시에 모든 삶의 고유함을 말합니다.',
    source: 'Constance Garnett translation, 1901 · Public Domain',
    year: 1878,
    collection: 'literature',
    shelfLabel: 'Literature Shelf · L2',
    reflectionPrompt: {
      ko: '요즘 내 ‘고유한 불행’을 한 문장으로 쓴다면 무엇일까?',
      en: 'If I were to put my own particular unhappiness into one sentence, what would it be?'
    }
  },
  {
    id: 'dostoevsky-brothers-k',
    author: 'Fyodor Dostoevsky',
    authorKo: '표도르 도스토옙스키',
    work: 'The Brothers Karamazov',
    workKo: '카라마조프가의 형제들',
    locator: 'Book V · Ch. 5 “The Grand Inquisitor”',
    era: 'RUSSIAN REALISM · 1880',
    en: "For the secret of man's being is not only to live but to have something to live for.",
    ko: '인간 존재의 비밀은 단지 사는 데 있지 않고, 무엇을 위해 살아갈지를 갖는 데 있다.',
    note: '대심문관의 입을 빌려 말해지는 문장. ‘무엇을 위해 사는가’라는 질문을 오늘의 서재로 가져옵니다.',
    source: 'Constance Garnett translation, 1912 · Public Domain',
    year: 1880,
    collection: 'literature',
    shelfLabel: 'Literature Shelf · L3',
    reflectionPrompt: {
      ko: '오늘 나를 일으켜 세우는 ‘그 무엇을 위해’는 무엇인가?',
      en: 'What is the “something to live for” lifting me today?'
    }
  },
  {
    id: 'shelley-ozymandias',
    author: 'Percy Bysshe Shelley',
    authorKo: '퍼시 비시 셸리',
    work: 'Ozymandias',
    workKo: '오지만디아스',
    locator: 'Lines 10–11',
    era: 'ROMANTIC · 1818',
    en: 'My name is Ozymandias, King of Kings; Look on my Works, ye Mighty, and despair!',
    ko: '“내 이름은 오지만디아스, 왕 중의 왕이다. 강자들이여, 내 업적을 보고 절망하라!”',
    note: '사막에 남은 거대한 유적과 새겨진 자만. 시간 앞에 모든 ‘업적’이 얼마나 평등한지 노래한 소네트입니다.',
    source: 'Ozymandias, 1818 · Public Domain',
    year: 1818,
    collection: 'literature',
    shelfLabel: 'Literature Shelf · L4',
    reflectionPrompt: {
      ko: '시간이 지나도 남았으면 하는 나의 ‘업적’은 무엇인가?',
      en: 'What work of mine do I hope will outlast me?'
    }
  },
  {
    id: 'dickens-tale-of-two-cities',
    author: 'Charles Dickens',
    authorKo: '찰스 디킨스',
    work: 'A Tale of Two Cities',
    workKo: '두 도시 이야기',
    locator: 'Book I · Ch. 1',
    era: 'VICTORIAN · 1859',
    en: 'It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness.',
    ko: '가장 좋은 시대이자 가장 나쁜 시대였으며, 지혜의 시대이자 어리석음의 시대였다.',
    note: '『두 도시 이야기』의 첫 문장. 한 시대를 양면으로 동시에 보는 시선을 보여 줍니다.',
    source: 'A Tale of Two Cities, 1859 · Public Domain',
    year: 1859,
    collection: 'literature',
    shelfLabel: 'Literature Shelf · L5',
    reflectionPrompt: {
      ko: '지금 이 시대를 ‘최고이자 최악’으로 부른다면 그 이유는 무엇일까?',
      en: 'If I called this age “the best and the worst,” what would each side be?'
    }
  },
  {
    id: 'austen-pride-prejudice',
    author: 'Jane Austen',
    authorKo: '제인 오스틴',
    work: 'Pride and Prejudice',
    workKo: '오만과 편견',
    locator: 'Ch. 1',
    era: 'REGENCY · 1813',
    en: 'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
    ko: '재산이 넉넉한 독신 남자가 아내를 구하고 있다는 것은 누구나 인정하는 보편적 진리이다.',
    note: '『오만과 편견』의 유명한 첫 문장. ‘보편적 진리’라고 단언하는 풍자 어린 어조가 빛을 발합니다.',
    source: 'Pride and Prejudice, 1813 · Public Domain',
    year: 1813,
    collection: 'literature',
    shelfLabel: 'Literature Shelf · L6',
    reflectionPrompt: {
      ko: '요즘 내가 ‘당연한 진리’처럼 굳게 믿고 있는 것은 무엇인가?',
      en: 'What do I take as a “universal truth” that might itself be satire?'
    }
  },
  {
    id: 'tagore-gitanjali-35',
    author: 'Rabindranath Tagore',
    authorKo: '라빈드라나트 타고르',
    work: 'Gitanjali',
    workKo: '기탄잘리',
    locator: 'Song 35',
    era: 'BENGALI MODERN · 1913',
    en: 'Where the mind is without fear and the head is held high; Where knowledge is free; Where the world has not been broken up into fragments by narrow domestic walls;',
    ko: '마음에 두려움이 없고 머리를 높이 들 수 있는 곳, 지식이 자유로운 곳, 세상이 좁은 담장에 갈라지지 않은 곳.',
    note: '타고르에게 노벨 문학상을 안긴 『기탄잘리』 제35송. 자유로운 정신이 숨 쉬는 나라를 기원합니다.',
    source: 'Gitanjali, Macmillan, 1913 · Public Domain',
    year: 1913,
    collection: 'literature',
    shelfLabel: 'Literature Shelf · L7',
    reflectionPrompt: {
      ko: '나의 생각을 갈라놓는 ‘좁은 담장’은 무엇인가?',
      en: 'What narrow walls fragment my thinking?'
    }
  }
];

export const QUOTE_COUNT = QUOTES.length;

const COLLECTION_BY_ID: Record<CollectionId, CollectionMeta> = COLLECTIONS.reduce(
  (acc, c) => {
    acc[c.id] = c;
    return acc;
  },
  {} as Record<CollectionId, CollectionMeta>
);

export function getCollection(id: CollectionId): CollectionMeta {
  return COLLECTION_BY_ID[id];
}

export function isCollectionId(value: unknown): value is CollectionId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(COLLECTION_BY_ID, value);
}

export function getQuoteById(id: string): ClassicPassage | undefined {
  return QUOTES.find((q) => q.id === id);
}

export function getQuoteIndex(id: string): number {
  return QUOTES.findIndex((q) => q.id === id);
}

/** Human-readable year: 180 → "180 CE", -375 → "c. 375 BCE", 1686 → "1686". */
export function formatQuoteYear(year: number): string {
  if (!Number.isFinite(year)) return '';
  if (year < 0) return `c. ${Math.abs(year)} BCE`;
  if (year < 1000) return `${year} CE`;
  return String(year);
}

/** All quotes on one shelf, in curated shelf order. */
export function getCollectionQuotes(collection: CollectionFilter): ClassicPassage[] {
  if (collection === 'all') return QUOTES;
  return QUOTES.filter((q) => q.collection === collection);
}

export function countByCollection(): Record<CollectionId, number> {
  const counts: Record<CollectionId, number> = { stoic: 0, 'east-asia': 0, literature: 0, philosophy: 0 };
  for (const q of QUOTES) counts[q.collection]++;
  return counts;
}

export interface CollectionPosition {
  /** 1-based position within the collection. */
  position: number;
  total: number;
}

export function getCollectionPosition(id: string): CollectionPosition {
  const q = getQuoteById(id);
  if (!q) return { position: 1, total: 1 };
  const shelf = getCollectionQuotes(q.collection);
  const idx = shelf.findIndex((s) => s.id === q.id);
  return { position: idx + 1, total: shelf.length };
}

/** Previous / next book within the same collection (wraps around the shelf). */
export function getAdjacentInCollection(id: string, direction: 1 | -1): ClassicPassage {
  const current = getQuoteById(id) ?? QUOTES[0];
  const shelf = getCollectionQuotes(current.collection);
  const idx = shelf.findIndex((s) => s.id === current.id);
  const next = ((idx + direction) % shelf.length + shelf.length) % shelf.length;
  return shelf[next];
}

/** Curated recommendation order: unread picks first on the active shelf. */
export function getRecommendedQuotes(readIds: readonly string[], collection: CollectionFilter = 'all'): ClassicPassage[] {
  const shelf = getCollectionQuotes(collection);
  const read = new Set(readIds);
  const unread = shelf.filter((q) => !read.has(q.id));
  return unread.length > 0 ? unread : shelf;
}

export type ShelfStatusFilter = 'recommend' | 'read';

export interface ShelfQuery {
  collection?: CollectionFilter;
  status?: ShelfStatusFilter;
  query?: string;
  readIds?: readonly string[];
  /** Collected quote ids (for status badges + optional ordering). */
  collectedIds?: readonly string[];
}

function matchesQuery(q: ClassicPassage, needle: string): boolean {
  if (!needle) return true;
  const haystack = [
    q.work,
    q.workKo,
    q.author,
    q.authorKo,
    q.shelfLabel,
    getCollection(q.collection).label,
    getCollection(q.collection).labelKo
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

/** Filter + order the shelf catalog for the Shelf Picker overlay. */
export function queryShelf(opts: ShelfQuery = {}): ClassicPassage[] {
  const collection = opts.collection ?? 'all';
  const status = opts.status ?? 'recommend';
  const readIds = opts.readIds ?? [];
  const read = new Set(readIds);
  const needle = (opts.query ?? '').trim().toLowerCase();

  let rows: ClassicPassage[];
  if (status === 'read') {
    // Most recently opened first (readBookIds is appended on open).
    rows = [...readIds]
      .reverse()
      .map((id) => getQuoteById(id))
      .filter((q): q is ClassicPassage => !!q && (collection === 'all' || q.collection === collection));
  } else {
    rows = getRecommendedQuotes(readIds, collection);
  }
  return rows.filter((q) => matchesQuery(q, needle)).filter((q) => {
    // status 'recommend' fallback when whole shelf is read still keeps everything readable.
    return status === 'read' ? read.has(q.id) : true;
  });
}
