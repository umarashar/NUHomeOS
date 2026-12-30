// Public holidays for Kuala Lumpur and Selangor. To add a year or move a date, edit this list.
// Each line: date, name (English, Malay, Indonesian), where ('' = both, 'kl' or 'sel'), note ('' , 'tentative' or 'employer').
export const HOLIDAYS = [
  ['2026-12-25', ['Christmas Day', 'Hari Krismas', 'Hari Natal'], '', ''],
  ['2027-01-01', ['New Year’s Day', 'Tahun Baru', 'Tahun Baru'], '', ''],
  ['2027-01-22', ['Thaipusam', 'Thaipusam', 'Thaipusam'], '', ''],
  ['2027-02-01', ['Federal Territory Day', 'Hari Wilayah Persekutuan', 'Hari Wilayah Persekutuan'], 'kl', ''],
  ['2027-02-06', ['Chinese New Year', 'Tahun Baru Cina', 'Tahun Baru Imlek'], '', ''],
  ['2027-02-07', ['Chinese New Year (Day 2)', 'Tahun Baru Cina (Hari Kedua)', 'Tahun Baru Imlek (Hari Kedua)'], '', ''],
  ['2027-02-08', ['Replacement Holiday (Chinese New Year)', 'Cuti Ganti (Tahun Baru Cina)', 'Libur Pengganti (Imlek)'], '', 'employer'],
  ['2027-02-24', ['Nuzul Al-Quran', 'Nuzul Al-Quran', 'Nuzulul Quran'], '', 'tentative'],
  ['2027-03-10', ['Hari Raya Aidilfitri', 'Hari Raya Aidilfitri', 'Idul Fitri'], '', 'tentative'],
  ['2027-03-11', ['Hari Raya Aidilfitri (Day 2)', 'Hari Raya Aidilfitri (Hari Kedua)', 'Idul Fitri (Hari Kedua)'], '', 'tentative'],
  ['2027-05-01', ['Labour Day', 'Hari Pekerja', 'Hari Buruh'], '', ''],
  ['2027-05-17', ['Hari Raya Haji', 'Hari Raya Haji', 'Idul Adha'], '', 'tentative'],
  ['2027-05-20', ['Wesak Day', 'Hari Wesak', 'Hari Waisak'], '', ''],
  ['2027-06-06', ['Awal Muharram', 'Awal Muharram', 'Tahun Baru Islam'], '', 'tentative'],
  ['2027-06-07', ['Agong’s Birthday', 'Hari Keputeraan Agong', 'Ulang Tahun Agong'], '', ''],
  ['2027-06-08', ['Replacement Holiday (Awal Muharram)', 'Cuti Ganti (Awal Muharram)', 'Libur Pengganti (Tahun Baru Islam)'], '', 'employer'],
  ['2027-08-15', ['Maulidur Rasul', 'Maulidur Rasul', 'Maulid Nabi'], '', 'tentative'],
  ['2027-08-16', ['Replacement Holiday (Maulidur Rasul)', 'Cuti Ganti (Maulidur Rasul)', 'Libur Pengganti (Maulid Nabi)'], '', 'employer'],
  ['2027-08-31', ['National Day (Merdeka)', 'Hari Kebangsaan (Merdeka)', 'Hari Nasional Malaysia'], '', ''],
  ['2027-09-16', ['Malaysia Day', 'Hari Malaysia', 'Hari Malaysia'], '', ''],
  ['2027-10-28', ['Deepavali', 'Deepavali', 'Deepavali'], '', 'tentative'],
  ['2027-12-11', ['Sultan of Selangor’s Birthday', 'Hari Keputeraan Sultan Selangor', 'Ulang Tahun Sultan Selangor'], 'sel', ''],
  ['2027-12-25', ['Christmas Day', 'Hari Krismas', 'Hari Natal'], '', ''],
];
const AT = { en: 0, ms: 1, id: 2 };
export const holidaysOn = (day, lang) => HOLIDAYS.filter((h) => h[0] === day)
  .map(([, names, where, note]) => ({ name: names[AT[lang] ?? 0], where, note }));

// What each day is about, keyed by its English name.
const ABOUT = {
  'New Year’s Day': ['The first day of the calendar year.', 'Hari pertama tahun kalendar.', 'Hari pertama tahun kalender.'],
  'Thaipusam': ['A Hindu festival honouring Lord Murugan. Devotees give thanks and fulfil vows, many at Batu Caves.', 'Perayaan Hindu menghormati Dewa Murugan. Penganut bersyukur dan menunaikan nazar, ramai di Batu Caves.', 'Perayaan Hindu untuk memuliakan Dewa Murugan. Umat bersyukur dan menunaikan nazar, banyak di Batu Caves.'],
  'Federal Territory Day': ['Marks Kuala Lumpur becoming a Federal Territory on 1 February 1974.', 'Memperingati Kuala Lumpur menjadi Wilayah Persekutuan pada 1 Februari 1974.', 'Memperingati Kuala Lumpur menjadi Wilayah Persekutuan pada 1 Februari 1974.'],
  'Chinese New Year': ['The start of the lunar new year, a time for family reunions and wishing for good fortune.', 'Permulaan tahun baru kalendar lunar, masa berkumpul keluarga dan mendoakan tuah.', 'Awal tahun baru kalender lunar, waktu berkumpul keluarga dan mengharap keberuntungan.'],
  'Nuzul Al-Quran': ['Remembers the first revelation of the Quran to Prophet Muhammad in Ramadan.', 'Memperingati penurunan wahyu pertama al-Quran kepada Nabi Muhammad pada bulan Ramadan.', 'Memperingati turunnya wahyu pertama Al-Quran kepada Nabi Muhammad di bulan Ramadan.'],
  'Hari Raya Aidilfitri': ['Celebrates the end of the Ramadan fast with prayers, forgiveness and visiting family.', 'Meraikan tamatnya puasa Ramadan dengan solat, bermaafan dan ziarah keluarga.', 'Merayakan berakhirnya puasa Ramadan dengan salat, saling memaafkan dan silaturahmi.'],
  'Labour Day': ['Honours workers and what they contribute.', 'Menghargai pekerja dan sumbangan mereka.', 'Menghargai para pekerja dan jasa mereka.'],
  'Hari Raya Haji': ['Remembers Prophet Ibrahim’s willingness to sacrifice, and marks the Hajj pilgrimage. Meat is shared with others.', 'Memperingati pengorbanan Nabi Ibrahim dan menandakan ibadah haji. Daging korban diagihkan.', 'Memperingati pengorbanan Nabi Ibrahim dan menandai ibadah haji. Daging kurban dibagikan.'],
  'Wesak Day': ['Buddhists mark the birth, enlightenment and passing of the Buddha.', 'Penganut Buddha memperingati kelahiran, pencerahan dan kemangkatan Buddha.', 'Umat Buddha memperingati kelahiran, pencerahan dan wafatnya Buddha.'],
  'Awal Muharram': ['The Islamic new year, recalling the Prophet’s migration from Mecca to Medina.', 'Tahun baru Islam, mengimbau hijrah Nabi dari Mekah ke Madinah.', 'Tahun baru Islam, mengenang hijrah Nabi dari Mekah ke Madinah.'],
  'Agong’s Birthday': ['The official birthday of the Yang di-Pertuan Agong, Malaysia’s King.', 'Hari keputeraan rasmi Yang di-Pertuan Agong, Raja Malaysia.', 'Hari ulang tahun resmi Yang di-Pertuan Agong, Raja Malaysia.'],
  'Maulidur Rasul': ['Celebrates the birth of Prophet Muhammad.', 'Meraikan hari kelahiran Nabi Muhammad.', 'Merayakan hari kelahiran Nabi Muhammad.'],
  'National Day (Merdeka)': ['Marks Malaya’s independence from British rule on 31 August 1957.', 'Memperingati kemerdekaan Tanah Melayu daripada British pada 31 Ogos 1957.', 'Memperingati kemerdekaan Malaya dari Inggris pada 31 Agustus 1957.'],
  'Malaysia Day': ['Marks the forming of Malaysia on 16 September 1963, joining Malaya, Sabah, Sarawak and Singapore.', 'Memperingati pembentukan Malaysia pada 16 September 1963: Tanah Melayu, Sabah, Sarawak dan Singapura.', 'Memperingati terbentuknya Malaysia pada 16 September 1963: Malaya, Sabah, Sarawak dan Singapura.'],
  'Deepavali': ['The Hindu festival of lights, celebrating the victory of light over darkness.', 'Pesta cahaya Hindu, meraikan kemenangan cahaya atas kegelapan.', 'Festival cahaya Hindu, merayakan kemenangan terang atas gelap.'],
  'Sultan of Selangor’s Birthday': ['The official birthday of the Sultan of Selangor.', 'Hari keputeraan rasmi Sultan Selangor.', 'Hari ulang tahun resmi Sultan Selangor.'],
  'Christmas Day': ['Christians celebrate the birth of Jesus Christ.', 'Penganut Kristian meraikan kelahiran Jesus Christ.', 'Umat Kristen merayakan kelahiran Yesus Kristus.'],
};
const REPLACEMENT = ['A day off in place of this holiday, which fell on a day already off:', 'Cuti ganti kerana hari ini jatuh pada hari cuti:', 'Libur pengganti karena hari ini jatuh pada hari libur:'];
export function holidayAbout(h, lang) {
  const at = AT[lang] ?? 0;
  const english = HOLIDAYS.find((x) => x[1][at] === h.name)?.[1][0] || h.name;
  const swap = english.match(/^Replacement Holiday \((.+)\)$/);
  const key = (swap ? swap[1] : english).replace(' (Day 2)', '');
  const about = ABOUT[key]?.[at] || '';
  return swap ? `${REPLACEMENT[at]} ${about}` : about;
}
