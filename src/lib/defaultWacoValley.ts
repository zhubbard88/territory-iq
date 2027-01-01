import { TerritoryDataset } from './types';

// Pre-warmed, CMS-verified Waco -> Rio Grande Valley (incl. Laredo & Brownsville) dataset for instant first load
export const DEFAULT_WACO_VALLEY_DATASET: TerritoryDataset = {
  id: 'waco-valley-edwards-pascal',
  territoryLabel: 'Waco → Rio Grande Valley, TX',
  productId: 'edwards-pascal',
  productName: 'PASCAL Precision (M-TEER & T-TEER)',
  company: 'Edwards Lifesciences',
  category: 'Structural Heart',
  stateCode: 'TX',
  yoySummary: 'M-TEER +137% YoY (83 → 197 FFS across 13 operators) · T-TEER 100% greenfield',
  defaultCenter: [-98.05, 28.85],
  defaultZoom: 6.1,
  regionViews: [
    { id: 'all', label: 'Full Corridor', center: [-98.05, 28.85], zoom: 6.1 },
    { id: 'waco_temple', label: 'Waco · Temple', center: [-97.28, 31.30], zoom: 9.0 },
    { id: 'austin', label: 'Austin · RR', center: [-97.73, 30.38], zoom: 10.2 },
    { id: 'san_antonio', label: 'San Antonio', center: [-98.53, 29.52], zoom: 10.8 },
    { id: 'coast_rgv', label: 'Corpus · Laredo · RGV', center: [-98.25, 26.85], zoom: 7.4 },
  ],
  sourceNote: 'CMS 2024 Medicare Physician & Inpatient Utilization, NPI Registry, US Census Geocoder & 2025 Open Payments.',
  builtAt: '2026-12-31',
  hospitals: [
    {
      ccn: '450388', name: 'Methodist Hospital (San Antonio)', street: '7700 Floyd Curl Dr', city: 'San Antonio', state: 'TX', zip: '78229',
      lat: 29.5074, lng: -98.5734, region: 'san_antonio', primaryDrg: 230, secondaryDrg: 480,
      physicians: [
        { npi: '1821183559', name: 'Dr. Jorge Alvarez', specialty: 'Interventional Cardiology', city: 'San Antonio', primaryVolume: 20, secondaryVolume: 0, adjacentVolume: 125, volumeByCode: { '33418': 20, '0569T': 0, '33361': 125, '33340': 0 }, otherHospitals: ['Baptist Medical Center', 'CHRISTUS Santa Rosa'], openPayments2025: { Edwards: 129, Abbott: 48, 'Boston Sci': 57 } },
        { npi: '1730150160', name: 'Dr. Daniel Donovan', specialty: 'Interventional Cardiology', city: 'San Antonio', primaryVolume: 15, secondaryVolume: 0, adjacentVolume: 67, volumeByCode: { '33418': 15, '0569T': 0, '33361': 67, '33340': 0 }, otherHospitals: ['CHRISTUS Santa Rosa', 'Baptist Medical Center'], openPayments2025: { Edwards: 328, Abbott: 519, 'Boston Sci': 103 } },
        { npi: '1003843830', name: 'Dr. James Garrison', specialty: 'Thoracic Surgery', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 63, volumeByCode: { '33418': 0, '0569T': 0, '33361': 63, '33340': 0 }, otherHospitals: ['Methodist Hospital Stone Oak'], openPayments2025: { Edwards: 168, Abbott: 436, Medtronic: 3959 } },
        { npi: '1164511200', name: 'Dr. Chad Stasik', specialty: 'Thoracic Surgery', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 44, volumeByCode: { '33418': 0, '0569T': 0, '33361': 44, '33340': 0 }, otherHospitals: ['Methodist Hospital Stone Oak'], openPayments2025: { Edwards: 122, Abbott: 431, Medtronic: 1937 } },
      ],
    },
    {
      ccn: '450431', name: "St. David's Medical Center (incl. Heart Hospital of Austin)", street: '919 E 32nd St', city: 'Austin', state: 'TX', zip: '78705',
      lat: 30.2908, lng: -97.7267, region: 'austin', primaryDrg: 176, secondaryDrg: 416,
      physicians: [
        { npi: '1972580652', name: 'Dr. Francis Zidar', specialty: 'Interventional Cardiology', city: 'Austin', primaryVolume: 22, secondaryVolume: 0, adjacentVolume: 36, volumeByCode: { '33418': 22, '0569T': 0, '33361': 36, '33340': 72 }, otherHospitals: ["St. David's Round Rock"], openPayments2025: { Edwards: 70, Abbott: 77857, 'Boston Sci': 22 } },
        { npi: '1710202916', name: 'Dr. John Moscona', specialty: 'Cardiology', city: 'Austin', primaryVolume: 16, secondaryVolume: 0, adjacentVolume: 41, volumeByCode: { '33418': 16, '0569T': 0, '33361': 41, '33340': 51 }, otherHospitals: ["St. David's South Austin", "St. David's Round Rock"], openPayments2025: { Edwards: 114, Abbott: 4161, Medtronic: 13466 } },
        { npi: '1134445539', name: 'Dr. Brendan Dewan', specialty: 'Thoracic Surgery', city: 'Austin', primaryVolume: 15, secondaryVolume: 0, adjacentVolume: 23, volumeByCode: { '33418': 15, '0569T': 0, '33361': 23, '33340': 0 }, otherHospitals: ["St. David's South Austin"], openPayments2025: { Abbott: 234, Medtronic: 18303, 'Boston Sci': 31 } },
        { npi: '1770507030', name: 'Dr. Mark Felger', specialty: 'Thoracic Surgery', city: 'Austin', primaryVolume: 12, secondaryVolume: 0, adjacentVolume: 24, volumeByCode: { '33418': 12, '0569T': 0, '33361': 24, '33340': 0 }, otherHospitals: ["St. David's Round Rock", "St. David's South Austin"], openPayments2025: { Edwards: 184, Abbott: 23, 'Boston Sci': 31 } },
        { npi: '1376727842', name: 'Dr. Faraz Kerendi', specialty: 'Cardiac Surgery', city: 'Austin', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 26, volumeByCode: { '33418': 0, '0569T': 0, '33361': 26, '33340': 0 }, otherHospitals: ["St. David's Round Rock"], openPayments2025: { Edwards: 2914, Abbott: 7049, Medtronic: 635, 'Boston Sci': 31 } },
      ],
    },
    {
      ccn: '670034', name: 'Baylor Scott & White Medical Center - Round Rock', street: '300 University Blvd', city: 'Round Rock', state: 'TX', zip: '78664',
      lat: 30.5599, lng: -97.6863, region: 'austin', primaryDrg: 145, secondaryDrg: 86,
      physicians: [
        { npi: '1245468545', name: 'Dr. Jose Condado Contreras', specialty: 'Interventional Cardiology', city: 'Round Rock', primaryVolume: 14, secondaryVolume: 0, adjacentVolume: 20, volumeByCode: { '33418': 14, '0569T': 0, '33361': 20, '33340': 40 }, otherHospitals: ["St. David's / Heart Hospital", 'BSW Temple'], openPayments2025: { Edwards: 12437, Abbott: 74, Medtronic: 8882, 'Boston Sci': 18 } },
        { npi: '1124087960', name: 'Dr. Arthur Mcunu', specialty: 'Structural Cardiology', city: 'Round Rock', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 30, volumeByCode: { '33418': 0, '0569T': 0, '33361': 30, '33340': 0 }, otherHospitals: [], openPayments2025: { Medtronic: 24 } },
        { npi: '1982710539', name: 'Dr. Edward Pottmeyer', specialty: 'Thoracic Surgery', city: 'Round Rock', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 29, volumeByCode: { '33418': 0, '0569T': 0, '33361': 29, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 174, Abbott: 58 } },
        { npi: '1609859776', name: 'Dr. Edmond Owen', specialty: 'Thoracic Surgery', city: 'Round Rock', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 27, volumeByCode: { '33418': 0, '0569T': 0, '33361': 27, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 25 } },
        { npi: '1518057884', name: 'Dr. Angel Caldera', specialty: 'Interventional Cardiology', city: 'Round Rock', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 19, volumeByCode: { '33418': 0, '0569T': 0, '33361': 19, '33340': 0 }, otherHospitals: ['BSW Temple'], openPayments2025: { Edwards: 10950, Abbott: 341, Medtronic: 1617, 'Boston Sci': 18 } },
        { npi: '1033231220', name: 'Dr. Nandu Gourineni', specialty: 'Cardiology', city: 'Lakeway', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 18, volumeByCode: { '33418': 0, '0569T': 0, '33361': 18, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 36, Abbott: 206, 'Boston Sci': 62 } },
      ],
    },
    {
      ccn: '450054', name: 'Baylor Scott & White Medical Center - Temple', street: '2401 S 31st St', city: 'Temple', state: 'TX', zip: '76508',
      lat: 31.0787, lng: -97.3659, region: 'waco_temple', primaryDrg: 106, secondaryDrg: 73,
      physicians: [
        { npi: '1255392494', name: 'Dr. Mark Lawrence', specialty: 'Interventional Cardiology', city: 'Temple', primaryVolume: 22, secondaryVolume: 0, adjacentVolume: 67, volumeByCode: { '33418': 22, '0569T': 0, '33361': 67, '33340': 119 }, otherHospitals: [], openPayments2025: { Edwards: 458, Abbott: 202, Medtronic: 822, 'Boston Sci': 163 } },
        { npi: '1407005176', name: 'Dr. Emmanuel Amulraj', specialty: 'Thoracic Surgery', city: 'Temple', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 99, volumeByCode: { '33418': 0, '0569T': 0, '33361': 99, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 1778, Abbott: 56, Medtronic: 35 } },
        { npi: '1508890260', name: 'Dr. Afshin Ehsan', specialty: 'Cardiology', city: 'Temple', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 49, volumeByCode: { '33418': 0, '0569T': 0, '33361': 49, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 92, Abbott: 194, Medtronic: 2488 } },
        { npi: '1881654317', name: 'Dr. Timothy Mixon', specialty: 'Interventional Cardiology', city: 'Temple', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 16, volumeByCode: { '33418': 0, '0569T': 0, '33361': 16, '33340': 12 }, otherHospitals: [], openPayments2025: {} },
        { npi: '1750623526', name: 'Dr. Mustafa Baldawi', specialty: 'Cardiac Surgery', city: 'Temple', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 15, volumeByCode: { '33418': 0, '0569T': 0, '33361': 15, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
      ],
    },
    {
      ccn: '450718', name: "St. David's Round Rock Medical Center", street: '2400 Round Rock Ave', city: 'Round Rock', state: 'TX', zip: '78681',
      lat: 30.5096, lng: -97.7118, region: 'austin', primaryDrg: 47, secondaryDrg: 115,
      physicians: [
        { npi: '1942214788', name: 'Dr. Hunter Kirkland', specialty: 'Thoracic Surgery', city: 'Austin', primaryVolume: 12, secondaryVolume: 0, adjacentVolume: 40, volumeByCode: { '33418': 12, '0569T': 0, '33361': 40, '33340': 0 }, otherHospitals: ["St. David's / Heart Hospital"], openPayments2025: { 'Boston Sci': 31 } },
        { npi: '1942460738', name: 'Dr. Robert Neely', specialty: 'Thoracic Surgery', city: 'Austin', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 30, volumeByCode: { '33418': 0, '0569T': 0, '33361': 30, '33340': 0 }, otherHospitals: ["St. David's / Heart Hospital"], openPayments2025: { Abbott: 160, 'Boston Sci': 31 } },
        { npi: '1508183799', name: 'Dr. Joshua Mckay', specialty: 'Interventional Cardiology', city: 'Harker Heights', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 26, volumeByCode: { '33418': 0, '0569T': 0, '33361': 26, '33340': 28 }, otherHospitals: ["St. David's / Heart Hospital"], openPayments2025: { Abbott: 1625, Medtronic: 1107, 'Boston Sci': 47 } },
        { npi: '1639277353', name: 'Dr. Sanjay Pandya', specialty: 'Interventional Cardiology', city: 'Harker Heights', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 21, volumeByCode: { '33418': 0, '0569T': 0, '33361': 21, '33340': 24 }, otherHospitals: ["St. David's / Heart Hospital"], openPayments2025: { Abbott: 156, Medtronic: 1159, 'Boston Sci': 14146 } },
      ],
    },
    {
      ccn: '450056', name: 'Ascension Seton Medical Center Austin', street: '1201 W 38th St', city: 'Austin', state: 'TX', zip: '78705',
      lat: 30.3060, lng: -97.7450, region: 'austin', primaryDrg: 98, secondaryDrg: 62,
      physicians: [
        { npi: '1063436152', name: 'Dr. Mark Pirwitz', specialty: 'Interventional Cardiology', city: 'Austin', primaryVolume: 13, secondaryVolume: 0, adjacentVolume: 26, volumeByCode: { '33418': 13, '0569T': 0, '33361': 26, '33340': 26 }, otherHospitals: [], openPayments2025: { Edwards: 2270, Abbott: 1173, Medtronic: 322, 'Boston Sci': 151 } },
        { npi: '1942519319', name: 'Dr. Mark Gajjar', specialty: 'Interventional Cardiology', city: 'Kyle', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 29, volumeByCode: { '33418': 0, '0569T': 0, '33361': 29, '33340': 0 }, otherHospitals: ['Ascension Seton Hays'], openPayments2025: { Edwards: 16930, Abbott: 29682 } },
        { npi: '1154484715', name: 'Dr. Tannon Carroll', specialty: 'Interventional Cardiology', city: 'Round Rock', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 18, volumeByCode: { '33418': 0, '0569T': 0, '33361': 18, '33340': 0 }, otherHospitals: ['Ascension Seton Williamson'], openPayments2025: { Edwards: 1313, Abbott: 115, Medtronic: 374, 'Boston Sci': 22 } },
        { npi: '1871669564', name: 'Dr. Juhana Karha', specialty: 'Interventional Cardiology', city: 'Austin', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 16, volumeByCode: { '33418': 0, '0569T': 0, '33361': 16, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
      ],
    },
    {
      ccn: '450713', name: "St. David's South Austin Medical Center", street: '901 West Ben White Blvd', city: 'Austin', state: 'TX', zip: '78704',
      lat: 30.2273, lng: -97.7735, region: 'austin', primaryDrg: 54, secondaryDrg: 102,
      physicians: [
        { npi: '1356313043', name: 'Dr. Eric Hoenicke', specialty: 'Thoracic Surgery', city: 'Austin', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 23, volumeByCode: { '33418': 0, '0569T': 0, '33361': 23, '33340': 0 }, otherHospitals: ["St. David's / Heart Hospital"], openPayments2025: { Edwards: 45, Abbott: 239, Medtronic: 542, 'Boston Sci': 31 } },
        { npi: '1043290935', name: 'Dr. Jeffrey Mcneil', specialty: 'Thoracic Surgery', city: 'Austin', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 17, volumeByCode: { '33418': 0, '0569T': 0, '33361': 17, '33340': 0 }, otherHospitals: ["St. David's / Heart Hospital"], openPayments2025: { Edwards: 3013, Abbott: 23, Medtronic: 214, 'Boston Sci': 31 } },
      ],
    },
    {
      ccn: '450058', name: 'Baptist Medical Center (San Antonio)', street: '111 Dallas Street', city: 'San Antonio', state: 'TX', zip: '78205',
      lat: 29.4330, lng: -98.4926, region: 'san_antonio', primaryDrg: 75, secondaryDrg: 71,
      physicians: [
        { npi: '1871872093', name: 'Dr. Jose Urencio Marcue', specialty: 'Cardiothoracic Surgery', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 48, volumeByCode: { '33418': 0, '0569T': 0, '33361': 48, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 200 } },
        { npi: '1760575278', name: 'Dr. Kiran Cheruku', specialty: 'Interventional Cardiology', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 34, volumeByCode: { '33418': 0, '0569T': 0, '33361': 34, '33340': 0 }, otherHospitals: ['Methodist Hospital Stone Oak'], openPayments2025: { Edwards: 434, Abbott: 107, 'Boston Sci': 25 } },
        { npi: '1376582460', name: 'Dr. Umang Shah', specialty: 'Cardiology', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 19, volumeByCode: { '33418': 0, '0569T': 0, '33361': 19, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 337, Medtronic: 186 } },
        { npi: '1508984303', name: 'Dr. Ourania Preventza', specialty: 'Thoracic Surgery', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 14, volumeByCode: { '33418': 0, '0569T': 0, '33361': 14, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
      ],
    },
    {
      ccn: '450213', name: 'University Hospital (UT Health San Antonio)', street: '4502 Medical Dr', city: 'San Antonio', state: 'TX', zip: '78229',
      lat: 29.5090, lng: -98.5740, region: 'san_antonio', primaryDrg: 69, secondaryDrg: 27,
      physicians: [
        { npi: '1427194687', name: 'Dr. Marvin Eng', specialty: 'Interventional Cardiology', city: 'San Antonio', primaryVolume: 11, secondaryVolume: 0, adjacentVolume: 18, volumeByCode: { '33418': 11, '0569T': 0, '33361': 18, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 17772, Abbott: 534, Medtronic: 283, 'Boston Sci': 235 } },
        { npi: '1225325426', name: 'Dr. Ahmed Almomani', specialty: 'Interventional Cardiology', city: 'San Antonio', primaryVolume: 11, secondaryVolume: 0, adjacentVolume: 16, volumeByCode: { '33418': 11, '0569T': 0, '33361': 16, '33340': 15 }, otherHospitals: ['Baptist Medical Center'], openPayments2025: { Edwards: 5967, Abbott: 94, Medtronic: 24, 'Boston Sci': 115 } },
        { npi: '1538513692', name: 'Dr. Aaron Bettenhausen', specialty: 'Thoracic Surgery', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 13, volumeByCode: { '33418': 0, '0569T': 0, '33361': 13, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
        { npi: '1255538682', name: 'Dr. Anand Prasad', specialty: 'Interventional Cardiology', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 11, volumeByCode: { '33418': 0, '0569T': 0, '33361': 11, '33340': 0 }, otherHospitals: ['Baptist Medical Center'], openPayments2025: {} },
      ],
    },
    {
      ccn: '450042', name: 'Ascension Providence (Waco)', street: '6901 Medical Parkway', city: 'Waco', state: 'TX', zip: '76712',
      lat: 31.5146, lng: -97.1980, region: 'waco_temple', primaryDrg: 11, secondaryDrg: 87,
      physicians: [
        { npi: '1699902585', name: 'Dr. Brian Barnett', specialty: 'Interventional Cardiology', city: 'Waco', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 17, volumeByCode: { '33418': 0, '0569T': 0, '33361': 17, '33340': 0 }, otherHospitals: ['BSW Hillcrest Waco'], openPayments2025: {} },
        { npi: '1952335259', name: 'Dr. Donald Young', specialty: 'Thoracic Surgery', city: 'Waco', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 17, volumeByCode: { '33418': 0, '0569T': 0, '33361': 17, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
      ],
    },
    {
      ccn: '450101', name: 'Baylor Scott & White Medical Center - Hillcrest (Waco)', street: '100 Hillcrest Medical Blvd', city: 'Waco', state: 'TX', zip: '76712',
      lat: 31.4910, lng: -97.1636, region: 'waco_temple', primaryDrg: 0, secondaryDrg: 24,
      physicians: [
        { npi: '1225074867', name: 'Dr. Christopher Kwon', specialty: 'Thoracic Surgery', city: 'Waco', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 21, volumeByCode: { '33418': 0, '0569T': 0, '33361': 21, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 988, Abbott: 2386, Medtronic: 226, 'Boston Sci': 139 } },
        { npi: '1073544235', name: 'Dr. Thomas Damato', specialty: 'Thoracic Surgery', city: 'Waco', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 12, volumeByCode: { '33418': 0, '0569T': 0, '33361': 12, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
      ],
    },
    {
      ccn: '670055', name: 'Methodist Hospital Stone Oak', street: '1139 E Sonterra Blvd', city: 'San Antonio', state: 'TX', zip: '78258',
      lat: 29.6150, lng: -98.4737, region: 'san_antonio', primaryDrg: 0, secondaryDrg: 49,
      physicians: [
        { npi: '1306952627', name: 'Dr. Devang Patel', specialty: 'Interventional Cardiology', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 35, volumeByCode: { '33418': 0, '0569T': 0, '33361': 35, '33340': 29 }, otherHospitals: ['Methodist Hospital', 'Baptist Medical Center'], openPayments2025: { Edwards: 60, Abbott: 22, Medtronic: 572, 'Boston Sci': 339 } },
        { npi: '1487858056', name: 'Dr. Brannon Hyde', specialty: 'Thoracic Surgery', city: 'San Antonio', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 16, volumeByCode: { '33418': 0, '0569T': 0, '33361': 16, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
      ],
    },
    {
      ccn: '450237', name: 'CHRISTUS Santa Rosa - Westover Hills', street: '2827 Babcock Road', city: 'San Antonio', state: 'TX', zip: '78229',
      lat: 29.5126, lng: -98.5915, region: 'san_antonio', primaryDrg: 24, secondaryDrg: 70, physicians: [],
    },
    {
      ccn: '450788', name: 'Corpus Christi Medical Center (Doctors Regional)', street: '6629 Woodridge Road', city: 'Corpus Christi', state: 'TX', zip: '78414',
      lat: 27.6814, lng: -97.3589, region: 'coast_rgv', primaryDrg: 31, secondaryDrg: 16,
      physicians: [
        { npi: '1386969343', name: 'Dr. Travis Taylor', specialty: 'Cardiology', city: 'Corpus Christi', primaryVolume: 14, secondaryVolume: 0, adjacentVolume: 0, volumeByCode: { '33418': 14, '0569T': 0, '33361': 0, '33340': 0 }, otherHospitals: ['CHRISTUS Spohn Shoreline'], openPayments2025: { Edwards: 19, Abbott: 151, Medtronic: 460, 'Boston Sci': 111 } },
      ],
    },
    {
      ccn: '450046', name: 'CHRISTUS Spohn Hospital Corpus Christi - Shoreline', street: '600 Elizabeth Street', city: 'Corpus Christi', state: 'TX', zip: '78404',
      lat: 27.7873, lng: -97.3921, region: 'coast_rgv', primaryDrg: 14, secondaryDrg: 0, physicians: [],
    },
    {
      ccn: '450147', name: 'DeTar Hospital Navarro (Victoria)', street: '506 E San Antonio St', city: 'Victoria', state: 'TX', zip: '77901',
      lat: 28.8077, lng: -97.0080, region: 'coast_rgv', primaryDrg: 0, secondaryDrg: 17, physicians: [],
    },
    {
      ccn: '450869', name: 'DHR Health (Doctors Hospital at Renaissance)', street: '5501 South McColl Rd', city: 'Edinburg', state: 'TX', zip: '78539',
      lat: 26.2527, lng: -98.2042, region: 'coast_rgv', primaryDrg: 20, secondaryDrg: 0,
      physicians: [
        { npi: '1932135779', name: 'Dr. Daniel Martinez', specialty: 'Thoracic Surgery', city: 'Edinburg', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 23, volumeByCode: { '33418': 0, '0569T': 0, '33361': 23, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
        { npi: '1144424920', name: 'Dr. Jose Escobar', specialty: 'Thoracic Surgery', city: 'Edinburg', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 17, volumeByCode: { '33418': 0, '0569T': 0, '33361': 17, '33340': 0 }, otherHospitals: [], openPayments2025: { Edwards: 34, Medtronic: 267 } },
        { npi: '1194793901', name: 'Dr. Benjamin Robalino', specialty: 'Structural Cardiology', city: 'McAllen', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 13, volumeByCode: { '33418': 0, '0569T': 0, '33361': 13, '33340': 0 }, otherHospitals: ['Rio Grande Regional Hospital'], openPayments2025: {} },
      ],
    },
    {
      ccn: '450119', name: 'South Texas Health System Heart / Edinburg', street: '1102 W Trenton Road', city: 'Edinburg', state: 'TX', zip: '78539',
      lat: 26.2633, lng: -98.1831, region: 'coast_rgv', primaryDrg: 32, secondaryDrg: 0,
      physicians: [
        { npi: '1528030426', name: 'Dr. Lester Dyke', specialty: 'Thoracic Surgery', city: 'McAllen', primaryVolume: 0, secondaryVolume: 0, adjacentVolume: 16, volumeByCode: { '33418': 0, '0569T': 0, '33361': 16, '33340': 0 }, otherHospitals: [], openPayments2025: {} },
      ],
    },
    {
      ccn: '450711', name: 'Rio Grande Regional Hospital (McAllen)', street: '101 E Ridge Rd', city: 'McAllen', state: 'TX', zip: '78503',
      lat: 26.1859, lng: -98.2238, region: 'coast_rgv', primaryDrg: 0, secondaryDrg: 20, physicians: [],
    },
    {
      ccn: '450033', name: 'Valley Baptist Medical Center - Harlingen', street: '2101 Pease St', city: 'Harlingen', state: 'TX', zip: '78550',
      lat: 26.1745, lng: -97.6715, region: 'coast_rgv', primaryDrg: 0, secondaryDrg: 0, physicians: [],
    },
    {
      ccn: '450028', name: 'Valley Baptist Medical Center - Brownsville', street: '1040 W Jefferson St', city: 'Brownsville', state: 'TX', zip: '78520',
      lat: 25.9175, lng: -97.5114, region: 'coast_rgv', primaryDrg: 0, secondaryDrg: 0, physicians: [],
    },
    {
      ccn: '450662', name: 'Valley Regional Medical Center (Brownsville)', street: '100 A Alton Gloor Blvd', city: 'Brownsville', state: 'TX', zip: '78526',
      lat: 25.9790, lng: -97.5161, region: 'coast_rgv', primaryDrg: 0, secondaryDrg: 0, physicians: [],
    },
    {
      ccn: '450029', name: 'Laredo Medical Center', street: '1700 E Saunders St', city: 'Laredo', state: 'TX', zip: '78041',
      lat: 27.5306, lng: -99.4794, region: 'coast_rgv', primaryDrg: 0, secondaryDrg: 0, physicians: [],
    },
    {
      ccn: '450643', name: 'Doctors Hospital of Laredo', street: '10700 McPherson Rd', city: 'Laredo', state: 'TX', zip: '78045',
      lat: 27.6042, lng: -99.4771, region: 'coast_rgv', primaryDrg: 0, secondaryDrg: 0, physicians: [],
    },
  ],
};
