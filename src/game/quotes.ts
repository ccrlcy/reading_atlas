/**
 * Reading Atlas — Classic Book Reader passages (Milestone 2).
 *
 * Twelve public-domain philosophical passages, each with the original English
 * text, a Korean translation and a short Korean reading note. Translations are
 * hard-public-domain English editions cited in `source`; every passage is safe
 * to republish (Project Gutenberg / Standard Ebooks territory).
 */
export interface ClassicPassage {
  id: string;
  author: string;
  authorKo: string;
  work: string;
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
}

export const QUOTES: ClassicPassage[] = [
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
    source: 'George Long translation, 1862 · Public Domain'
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
    source: 'Richard M. Gummere translation, 1917 · Public Domain'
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
    source: 'Elizabeth Carter translation, 1758 · Public Domain'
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
    source: 'Benjamin Jowett translation, 1871 · Public Domain'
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
    source: 'W. D. Ross translation, 1908 · Public Domain'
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
    source: 'R. H. M. Elwes translation, 1883 · Public Domain'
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
    source: 'Charles Cotton translation, rev. W. C. Hazlitt, 1877 · Public Domain'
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
    source: 'Walden, 1854 · Public Domain'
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
    source: 'Essays, 1625 edition · Public Domain'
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
    source: 'James Legge translation, 1893 · Public Domain'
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
    source: 'James Legge translation, 1891 · Public Domain'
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
    source: 'Essays: First Series, 1841 · Public Domain'
  }
];

export const QUOTE_COUNT = QUOTES.length;

export function getQuoteById(id: string): ClassicPassage | undefined {
  return QUOTES.find((q) => q.id === id);
}
