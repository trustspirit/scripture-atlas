// The same person on 「복음의 역사 개요」 (https://github.com/trustspirit/gospel-history), the owner's timeline of the
// scriptures and Church history beside the world history of the same years: the atlas tells where, the timeline when.
// Its stations are in its data/people.js; the links the other way are in its data/atlas.js, and
// tests/timeline.test.mjs checks one table against the other. Pure, no DOM.
const TIMELINE_URL = 'https://trustspirit.github.io/gospel-history/';

// the same id in both
const SAME_ID = [
  'enoch', 'noah', 'melchizedek', 'abraham', 'isaac', 'moses', 'joshua', 'ruth', 'deborah', 'gideon', 'samson', 'hannah',
  'samuel', 'david', 'solomon', 'ahab', 'elijah', 'elisha', 'jonah', 'rehoboam', 'isaiah', 'hezekiah', 'josiah', 'jeremiah',
  'zedekiah', 'daniel', 'ezekiel', 'zerubbabel', 'esther', 'ezra', 'nehemiah',
  'jesus-christ', 'paul',
  'lehi', 'enos', 'king-benjamin', 'abinadi', 'captain-moroni', 'mormon', 'brother-of-jared', 'ether',
  'joseph-smith', 'brigham-young', 'john-taylor', 'wilford-woodruff', 'lorenzo-snow', 'joseph-f-smith', 'heber-j-grant',
  'george-albert-smith', 'david-o-mckay', 'joseph-fielding-smith', 'harold-b-lee', 'spencer-w-kimball', 'ezra-taft-benson',
  'howard-w-hunter', 'gordon-b-hinckley', 'thomas-s-monson', 'russell-m-nelson', 'dallin-h-oaks',
];

/** Person id here → their station there (a couple, or Peter, James and John, share one). */
export const TIMELINE_ID = Object.freeze({
  ...Object.fromEntries(SAME_ID.map(id => [id, id])),
  adam: 'adam-eve',
  eve: 'adam-eve',
  sarah: 'abraham',
  rebekah: 'isaac',
  'jacob-israel': 'jacob',
  rachel: 'jacob',
  'joseph-of-egypt': 'joseph-egypt',
  'saul-king': 'saul',
  jeroboam: 'jeroboam-1',
  'mary-mother-of-jesus': 'mary',
  'john-the-baptist': 'john-baptist',
  peter: 'peter-james-john',
  'james-son-of-zebedee': 'peter-james-john',
  'john-son-of-zebedee': 'john-revelator',
  sariah: 'lehi',
  'nephi-son-of-lehi': 'nephi',
  'jacob-son-of-lehi': 'jacob-bom',
  'mosiah-son-of-benjamin': 'mosiah-2',
  'alma-the-elder': 'alma-elder',
  'alma-the-younger': 'alma',
  'ammon-son-of-mosiah': 'ammon',
  'helaman-son-of-alma': 'helaman',
  'nephi-son-of-helaman': 'nephi-helaman',
  'samuel-the-lamanite': 'samuel-lamanite',
  'nephi-son-of-nephi': 'nephi-3',
  'moroni-son-of-mormon': 'moroni',
});

/** The address that opens the person on the timeline, or null when it does not have them. */
export const timelineUrl = (id) => (Object.hasOwn(TIMELINE_ID, id) ? `${TIMELINE_URL}#person=${TIMELINE_ID[id]}` : null);
