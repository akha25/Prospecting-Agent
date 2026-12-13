The bundled higher-education website catalog is derived from Hipo's university-domains-list,
file world_universities_and_domains.json, Git blob c604410ddc9c8133b30b679eb05797b9071ee320.
https://github.com/Hipo/university-domains-list
See HIPO-LICENSE.txt. HTTP entries may be attempted at HTTPS. The catalog is a discovery
source. Contacts come from source institution pages, and older site URLs may be stale.

The seed file adds a small selection of education departments and schools drawn from
government and institution websites and the UWC school directory:
https://in.uwc.org/our-schools-colleges/
https://saras.cbse.gov.in/SARAS/AffiliatedList/AfflicationDetails/2730017
https://www.aph.gov.au/About_Parliament/Parliamentary_departments/Parliamentary_Library/Research/Quick_Guides/2024-25/School_education
https://www.gov.uk/government/organisations/department-for-education

For broader school coverage, import a local public institution CSV with headers
Institution,Website,Country,Type. Country is a two-letter code and Type is school,
college or administration. The scanner also recognizes the English Department for
Education GIAS EstablishmentName and SchoolWebsite columns (with GB/school defaults).
https://get-information-schools.service.gov.uk/
