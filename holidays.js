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
