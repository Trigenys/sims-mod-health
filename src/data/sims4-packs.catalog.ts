import type { Locale } from "../i18n/i18n";

export type Sims4PackCategory = "expansion" | "game" | "stuff" | "kit" | "free";

export type Sims4PackMetadata = {
  code: string;
  category: Sims4PackCategory;
  nameEn: string;
  nameFr: string;
  releaseYear: number;
  summaryEn: string;
  summaryFr: string;
};

/**
 * Offline, versioned descriptive catalog for The Sims 4 packs.
 *
 * IMPORTANT SEMANTIC BOUNDARY:
 * This catalog provides ONLY descriptive metadata (official name, category,
 * release year, short summary). It NEVER proves local presence, file integrity,
 * ownership/entitlement, or patch compatibility — those come exclusively from
 * the local Rust inventory and verified compatibility manifests.
 */
export const SIMS4_PACK_CATALOG_VERSION = "2026.12";
// Names: EA storefront EN/FR; folder codes and release years: Crinrict DLC reference.
// Source scope and limitations are documented in docs/qualification/pack-catalog-2026-12.md.

const PACK_ENTRIES: Sims4PackMetadata[] = [
  // Expansion Packs (EP)
  { code: "EP01", category: "expansion", nameEn: "Get to Work", nameFr: "Au Travail", releaseYear: 2015, summaryEn: "Active doctor, detective and scientist careers, retail stores and aliens.", summaryFr: "Carrières actives médecin, détective et scientifique, magasins et extraterrestres." },
  { code: "EP02", category: "expansion", nameEn: "Get Together", nameFr: "Vivre Ensemble", releaseYear: 2015, summaryEn: "Clubs system, Windenburg world, DJ and dancing skills.", summaryFr: "Système de groupes, monde Windenburg, compétences DJ et danse." },
  { code: "EP03", category: "expansion", nameEn: "City Living", nameFr: "Vie Citadine", releaseYear: 2016, summaryEn: "San Myshuno apartments, festivals, penthouses and multicultural cuisine.", summaryFr: "Appartements de San Myshuno, festivals, penthouses et cuisine du monde." },
  { code: "EP04", category: "expansion", nameEn: "Cats & Dogs", nameFr: "Chiens et Chats", releaseYear: 2017, summaryEn: "Create-a-Pet, Brindleton Bay and veterinary clinic ownership.", summaryFr: "Créer un animal, Brindleton Bay et gestion de clinique vétérinaire." },
  { code: "EP05", category: "expansion", nameEn: "Seasons", nameFr: "Saisons", releaseYear: 2018, summaryEn: "Dynamic weather, four seasons, calendar holidays and gardening career.", summaryFr: "Météo dynamique, quatre saisons, calendrier des fêtes et jardinage." },
  { code: "EP06", category: "expansion", nameEn: "Get Famous", nameFr: "Heure de gloire", releaseYear: 2018, summaryEn: "Celebrity fame and reputation, acting career and Del Sol Valley.", summaryFr: "Notoriété et réputation, carrière d'acteur et Del Sol Valley." },
  { code: "EP07", category: "expansion", nameEn: "Island Living", nameFr: "Îles paradisiaques", releaseYear: 2019, summaryEn: "Sulani tropical world, mermaids, conservationist career and island culture.", summaryFr: "Monde tropical de Sulani, sirènes, écologie et culture insulaire." },
  { code: "EP08", category: "expansion", nameEn: "Discover University", nameFr: "À la fac", releaseYear: 2019, summaryEn: "Britechester campus life, degrees, robotics and roommates.", summaryFr: "Campus de Britechester, diplômes universitaires, robotique et colocataires." },
  { code: "EP09", category: "expansion", nameEn: "Eco Lifestyle", nameFr: "Écologie", releaseYear: 2020, summaryEn: "Evergreen Harbor, eco footprint, neighborhood action plans and fabrication.", summaryFr: "Evergreen Harbor, empreinte écologique, plans d'action et fabrication." },
  { code: "EP10", category: "expansion", nameEn: "Snowy Escape", nameFr: "Escapade enneigée", releaseYear: 2020, summaryEn: "Mt. Komorebi, winter sports, hot springs, lifestyles and sentiments.", summaryFr: "Mont Komorebi, sports d'hiver, sources chaudes, styles de vie et sentiments." },
  { code: "EP11", category: "expansion", nameEn: "Cottage Living", nameFr: "Vie à la campagne", releaseYear: 2021, summaryEn: "Henford-on-Bagley, farm animals, oversized crops and village fairs.", summaryFr: "Henford-on-Bagley, animaux de la ferme, cultures géantes et foires." },
  { code: "EP12", category: "expansion", nameEn: "High School Years", nameFr: "Années lycée", releaseYear: 2022, summaryEn: "Copperdale, active high school classes, prom, thrift store and Trendi.", summaryFr: "Copperdale, lycée actif, bal de promo, friperie et Trendi." },
  { code: "EP13", category: "expansion", nameEn: "Growing Together", nameFr: "Grandir ensemble", releaseYear: 2023, summaryEn: "San Sequoia, infant milestones, family dynamics and social compatibility.", summaryFr: "San Sequoia, étapes des nourrissons, dynamiques familiales et affinités." },
  { code: "EP14", category: "expansion", nameEn: "Horse Ranch", nameFr: "Vie au ranch", releaseYear: 2023, summaryEn: "Chestnut Ridge, horses, mini goats/sheep, riding and nectar making.", summaryFr: "Chestnut Ridge, chevaux, mini-chèvres et moutons, équitation et nectar." },
  { code: "EP15", category: "expansion", nameEn: "For Rent", nameFr: "À louer", releaseYear: 2023, summaryEn: "Tomarang, multi-family residential rentals, landlords and tenants.", summaryFr: "Tomarang, locations résidentielles multi-foyers, propriétaires et locataires." },
  { code: "EP16", category: "expansion", nameEn: "Lovestruck", nameFr: "Amour fou", releaseYear: 2024, summaryEn: "Ciudad Enamorada, Cupid's Corner dating, attraction and romance dynamics.", summaryFr: "Ciudad Enamorada, Coin de Cupidon, attirance et dynamiques amoureuses." },
  { code: "EP17", category: "expansion", nameEn: "Life & Death", nameFr: "À la vie, à la mort", releaseYear: 2024, summaryEn: "Ravenwood, Grim Reaper career, wills, funerals, ghosts and rebirth.", summaryFr: "Ravenwood, carrière Faucheuse, testaments, funérailles, fantômes et renaissance." },
  { code: "EP18", category: "expansion", nameEn: "Businesses & Hobbies", nameFr: "Business et loisirs", releaseYear: 2025, summaryEn: "Nordhaven, small business venues, tattooing and pottery skills.", summaryFr: "Nordhaven, petites entreprises, tatouage et poterie." },
  { code: "EP19", category: "expansion", nameEn: "Enchanted by Nature", nameFr: "Nature enchantée", releaseYear: 2025, summaryEn: "Innisgreen, fairies, apothecary, natural living and plant ailments.", summaryFr: "Innisgreen, fées, apothicaire, vie en harmonie avec la nature." },

  // Game Packs (GP)
  { code: "GP01", category: "game", nameEn: "Outdoor Retreat", nameFr: "Destination Nature", releaseYear: 2015, summaryEn: "Granite Falls camping destination, herbalism skill and hermit.", summaryFr: "Camping à Granite Falls, herboristerie et ermite." },
  { code: "GP02", category: "game", nameEn: "Spa Day", nameFr: "Détente au Spa", releaseYear: 2015, summaryEn: "Wellness skill, yoga, meditation, massages, saunas and manicures.", summaryFr: "Compétence Bien-être, yoga, méditation, massages, saunas et manucures." },
  { code: "GP03", category: "game", nameEn: "Dine Out", nameFr: "Au Restaurant", releaseYear: 2016, summaryEn: "Build, own and manage custom restaurants and experimental cuisine.", summaryFr: "Construire et gérer des restaurants et cuisine expérimentale." },
  { code: "GP04", category: "game", nameEn: "Vampires", nameFr: "Vampires", releaseYear: 2017, summaryEn: "Forgotten Hollow, vampire occult powers, weaknesses and gothic decor.", summaryFr: "Forgotten Hollow, pouvoirs et faiblesses de vampires et décor gothique." },
  { code: "GP05", category: "game", nameEn: "Parenthood", nameFr: "Être parents", releaseYear: 2017, summaryEn: "Parenting skill, character values, school projects and family phases.", summaryFr: "Compétence Éducation, qualités personnelles, projets scolaires et phases." },
  { code: "GP06", category: "game", nameEn: "Jungle Adventure", nameFr: "Dans la jungle", releaseYear: 2018, summaryEn: "Selvadorada destination, temple exploration, archaeology and artifacts.", summaryFr: "Destination Selvadorada, exploration de temples, archéologie et reliques." },
  { code: "GP07", category: "game", nameEn: "StrangerVille", nameFr: "StrangerVille", releaseYear: 2019, summaryEn: "Story-driven mystery in StrangerVille desert town and military career.", summaryFr: "Enquête narrative à StrangerVille et carrière militaire." },
  { code: "GP08", category: "game", nameEn: "Realm of Magic", nameFr: "Monde magique", releaseYear: 2019, summaryEn: "Glimmerbrook, Magic Realm, spellcasters, potions and familiars.", summaryFr: "Glimmerbrook, Monde magique, jeteurs de sorts, potions et familiers." },
  { code: "GP09", category: "game", nameEn: "Star Wars: Journey to Batuu", nameFr: "Star Wars : Voyage sur Batuu", releaseYear: 2020, summaryEn: "Batuu destination, faction missions, lightsabers and droids.", summaryFr: "Destination Batuu, missions de factions, sabres laser et droïdes." },
  { code: "GP10", category: "game", nameEn: "Dream Home Decorator", nameFr: "Décoration d'intérieur", releaseYear: 2021, summaryEn: "Active interior decorator career, modular furniture and client gigs.", summaryFr: "Carrière active de décorateur d'intérieur et mobilier modulaire." },
  { code: "GP11", category: "game", nameEn: "My Wedding Stories", nameFr: "Mariage", releaseYear: 2022, summaryEn: "Tartosa coastal world, multi-event wedding planning and ceremonies.", summaryFr: "Monde côtier de Tartosa, planification de mariages et cérémonies." },
  { code: "GP12", category: "game", nameEn: "Werewolves", nameFr: "Loups-garous", releaseYear: 2022, summaryEn: "Moonwood Mill, werewolf packs, lunar cycle and occult lore.", summaryFr: "Moonwood Mill, meutes de loups-garous, cycle lunaire et légendes." },

  // Stuff Packs (SP01–SP18, SP46, SP49)
  { code: "SP01", category: "stuff", nameEn: "Luxury Party Stuff", nameFr: "Soirées de Luxe", releaseYear: 2015, summaryEn: "Formal party attire, banquet table and fountain.", summaryFr: "Tenues de soirée, table de banquet et fontaine." },
  { code: "SP02", category: "stuff", nameEn: "Perfect Patio Stuff", nameFr: "Ambiance Patio", releaseYear: 2015, summaryEn: "Hot tubs, outdoor kitchens and patio furnishings.", summaryFr: "Bains à remous, cuisines extérieures et mobilier de patio." },
  { code: "SP03", category: "stuff", nameEn: "Cool Kitchen Stuff", nameFr: "En Cuisine", releaseYear: 2015, summaryEn: "Ice cream maker and modern kitchen appliances.", summaryFr: "Sorbetière et équipements de cuisine modernes." },
  { code: "SP04", category: "stuff", nameEn: "Spooky Stuff", nameFr: "Accessoires Effrayants", releaseYear: 2015, summaryEn: "Pumpkin carving, costumes and spooky party items.", summaryFr: "Sculpture de citrouilles, déguisements et fêtes effrayantes." },
  { code: "SP05", category: "stuff", nameEn: "Movie Hangout Stuff", nameFr: "Comme au cinéma", releaseYear: 2016, summaryEn: "Projector screens, popcorn maker and bohemian decor.", summaryFr: "Écrans de projection, machine à pop-corn et déco bohème." },
  { code: "SP06", category: "stuff", nameEn: "Romantic Garden Stuff", nameFr: "Jardin Romantique", releaseYear: 2016, summaryEn: "Victorian garden objects, wishing well and fountain.", summaryFr: "Jardin victorien, puits à souhaits et fontaine." },
  { code: "SP07", category: "stuff", nameEn: "Kids Room Stuff", nameFr: "Chambre d'enfants", releaseYear: 2016, summaryEn: "Voidcritters battle station, puppet theater and kids furniture.", summaryFr: "Station Créatures du Vide, théâtre de marionnettes et mobilier enfant." },
  { code: "SP08", category: "stuff", nameEn: "Backyard Stuff", nameFr: "En plein air", releaseYear: 2016, summaryEn: "Lawn water slides, bird feeders and wind chimes.", summaryFr: "Pistes de glisse, mangeoires à oiseaux et carillons." },
  { code: "SP09", category: "stuff", nameEn: "Vintage Glamour Stuff", nameFr: "Accessoires Vintage", releaseYear: 2016, summaryEn: "Butler service, vanity table and globe bar.", summaryFr: "Service de majordome, coiffeuse et bar globe." },
  { code: "SP10", category: "stuff", nameEn: "Bowling Night Stuff", nameFr: "Soirée Bowling", releaseYear: 2017, summaryEn: "Bowling lanes, skill and retro bowling alley decor.", summaryFr: "Pistes et compétence bowling, déco rétro." },
  { code: "SP11", category: "stuff", nameEn: "Fitness Stuff", nameFr: "Fitness", releaseYear: 2017, summaryEn: "Rock climbing treadmill, workout videos and earbuds.", summaryFr: "Mur d'escalade, vidéos de sport et écouteurs." },
  { code: "SP12", category: "stuff", nameEn: "Toddler Stuff", nameFr: "Bambins", releaseYear: 2017, summaryEn: "Playdates, jungle gym, ball pit and toddler fashion.", summaryFr: "Aires de jeux, piscine à balles et vêtements pour bambins." },
  { code: "SP13", category: "stuff", nameEn: "Laundry Day Stuff", nameFr: "Jour de lessive", releaseYear: 2018, summaryEn: "Washing machines, dryers, wash tubs and clotheslines.", summaryFr: "Lave-linge, sèche-linge, bassines et cordes à linge." },
  { code: "SP14", category: "stuff", nameEn: "My First Pet Stuff", nameFr: "Premier animal de compagnie", releaseYear: 2018, summaryEn: "Small caged rodents and pet-themed decor.", summaryFr: "Petits rongeurs en cage et décoration animalière." },
  { code: "SP15", category: "stuff", nameEn: "Moschino Stuff", nameFr: "Moschino", releaseYear: 2019, summaryEn: "Freelance fashion photographer career and tripod studio.", summaryFr: "Carrière photographe de mode indépendant et studio photo." },
  { code: "SP16", category: "stuff", nameEn: "Tiny Living Stuff", nameFr: "Mini-maisons", releaseYear: 2020, summaryEn: "Tiny home residential lot perks and Murphy beds.", summaryFr: "Bonus de terrains mini-maisons et lits escamotables." },
  { code: "SP17", category: "stuff", nameEn: "Nifty Knitting Stuff", nameFr: "Tricot de pro", releaseYear: 2020, summaryEn: "Knitting skill, rocking chairs and Plopsy marketplace.", summaryFr: "Compétence tricot, fauteuils à bascule et boutique Plopsy." },
  { code: "SP18", category: "stuff", nameEn: "Paranormal Stuff", nameFr: "Paranormal", releaseYear: 2021, summaryEn: "Haunted house lots, medium skill, Bonehilda and paranormal investigator.", summaryFr: "Maisons hantées, médium, Brunehilde et enquêteur paranormal." },
  { code: "SP46", category: "stuff", nameEn: "Home Chef Hustle Stuff", nameFr: "Passion cuisine", releaseYear: 2023, summaryEn: "Waffle maker, pizza oven, stand mixer and food sales table.", summaryFr: "Gaufrier, four à pizza, robot culinaire et stand de vente." },
  { code: "SP49", category: "stuff", nameEn: "Crystal Creations Stuff", nameFr: "Créations en cristal", releaseYear: 2024, summaryEn: "Gemology skill, jewelry crafting and charged crystal effects.", summaryFr: "Gemmologie, création de bijoux et cristaux chargés." },

  // Free Packs
  { code: "FP01", category: "free", nameEn: "Holiday Celebration Pack", nameFr: "Pack Fêtes de fin d'année", releaseYear: 2014, summaryEn: "Free seasonal holiday decorations and festive outfits.", summaryFr: "Décorations et tenues festives gratuites." },

  // Selected Kits (SP20+)
  { code: "SP20", category: "kit", nameEn: "Throwback Fit Kit", nameFr: "Kit Look rétro", releaseYear: 2021, summaryEn: "90s athletic-inspired CAS outfits.", summaryFr: "Tenues de sport rétro inspirées des années 90." },
  { code: "SP21", category: "kit", nameEn: "Country Kitchen Kit", nameFr: "Kit Cuisine rustique", releaseYear: 2021, summaryEn: "Vintage country kitchen cabinets and appliances.", summaryFr: "Cuisine rustique et électroménager vintage." },
  { code: "SP22", category: "kit", nameEn: "Bust the Dust Kit", nameFr: "Kit Nettoyage de printemps", releaseYear: 2021, summaryEn: "Dust gameplay system, vacuums and dust bunnies.", summaryFr: "Système de poussière, aspirateurs et moutons de poussière." },
  { code: "SP23", category: "kit", nameEn: "Courtyard Oasis Kit", nameFr: "Kit Riad de rêve", releaseYear: 2021, summaryEn: "Moroccan-inspired courtyard architecture and decor.", summaryFr: "Architecture et décoration de riad marocain." },
  { code: "SP24", category: "kit", nameEn: "Fashion Street Kit", nameFr: "Kit Rue de la mode", releaseYear: 2021, summaryEn: "Mumbai-inspired vibrant streetwear fashion.", summaryFr: "Mode urbaine colorée inspirée de Mumbai." },
  { code: "SP25", category: "kit", nameEn: "Industrial Loft Kit", nameFr: "Kit Loft industriel", releaseYear: 2021, summaryEn: "Converted warehouse furniture and architectural details.", summaryFr: "Mobilier industriel inspiré des lofts de Brooklyn." },
  { code: "SP26", category: "kit", nameEn: "Incheon Arrivals Kit", nameFr: "Kit Incheon Style", releaseYear: 2021, summaryEn: "Seoul airport-inspired modern fashion.", summaryFr: "Mode contemporaine inspirée de Séoul." },
  { code: "SP28", category: "kit", nameEn: "Modern Menswear Kit", nameFr: "Kit Nouveaux styles masculins", releaseYear: 2021, summaryEn: "Contemporary menswear collection.", summaryFr: "Collection de mode masculine contemporaine." },
  { code: "SP29", category: "kit", nameEn: "Blooming Rooms Kit", nameFr: "Kit Intérieurs fleuris", releaseYear: 2021, summaryEn: "Indoor plants, hanging greenery and botanical decor.", summaryFr: "Plantes d'intérieur et décoration botanique." },
  { code: "SP30", category: "kit", nameEn: "Carnaval Streetwear Kit", nameFr: "Kit Tenues de carnaval", releaseYear: 2022, summaryEn: "Brazilian Carnival-inspired vibrant outfits.", summaryFr: "Tenues festives inspirées du carnaval brésilien." },
  { code: "SP31", category: "kit", nameEn: "Decor to the Max Kit", nameFr: "Kit Déco maximaliste", releaseYear: 2022, summaryEn: "Bold maximalist wallpaper, patterns and furniture.", summaryFr: "Décoration maximaliste audacieuse et motifs colorés." },
  { code: "SP32", category: "kit", nameEn: "Moonlight Chic Kit", nameFr: "Kit Tenues de soirée", releaseYear: 2022, summaryEn: "Parisian-inspired evening and date-night outfits.", summaryFr: "Tenues de soirée d'inspiration parisienne." },
  { code: "SP33", category: "kit", nameEn: "Little Campers Kit", nameFr: "Kit Petits campeurs", releaseYear: 2022, summaryEn: "Backyard camping and playful kids' outdoor gear.", summaryFr: "Camping de jardin et jeux d'extérieur pour enfants." },
  { code: "SP34", category: "kit", nameEn: "First Fits Kit", nameFr: "Kit Premiers looks", releaseYear: 2022, summaryEn: "Trendy everyday outfits for child Sims.", summaryFr: "Tenues quotidiennes tendance pour enfants." },
  { code: "SP35", category: "kit", nameEn: "Desert Luxe Kit", nameFr: "Kit Luxe dans le désert", releaseYear: 2022, summaryEn: "Southwestern-inspired indoor/outdoor stone and wood furniture.", summaryFr: "Mobilier intérieur/extérieur inspiré du désert." },
  { code: "SP36", category: "kit", nameEn: "Pastel Pop Kit", nameFr: "Kit Pastel Pop", releaseYear: 2022, summaryEn: "Playful pastel bedroom and living room decor.", summaryFr: "Décoration pastel rétro et ludique." },
  { code: "SP37", category: "kit", nameEn: "Everyday Clutter Kit", nameFr: "Kit Objets du quotidien", releaseYear: 2022, summaryEn: "Lived-in clutter objects for realistic rooms.", summaryFr: "Petits objets du quotidien pour personnaliser les pièces." },
  { code: "SP38", category: "kit", nameEn: "Simtimates Collection Kit", nameFr: "Kit Collection Simtimité", releaseYear: 2023, summaryEn: "Loungewear and intimate apparel.", summaryFr: "Lingerie et tenues d'intérieur." },
  { code: "SP39", category: "kit", nameEn: "Bathroom Clutter Kit", nameFr: "Kit Objets de salle de bain", releaseYear: 2023, summaryEn: "Bathroom accessories and lived-in toiletries.", summaryFr: "Accessoires et objets du quotidien pour la salle de bain." },
  { code: "SP40", category: "kit", nameEn: "Greenhouse Haven Kit", nameFr: "Kit Havre végétal", releaseYear: 2023, summaryEn: "Glass greenhouse windows, roofs and gardening clutter.", summaryFr: "Serre vitrée et accessoires de jardinage." },
  { code: "SP41", category: "kit", nameEn: "Basement Treasures Kit", nameFr: "Kit Trésors du grenier", releaseYear: 2023, summaryEn: "Hand-me-down and thrifted vintage basement furniture.", summaryFr: "Mobilier chiné et souvenirs de grenier." },
  { code: "SP42", category: "kit", nameEn: "Grunge Revival Kit", nameFr: "Kit Retour du grunge", releaseYear: 2023, summaryEn: "90s grunge-inspired layered streetwear.", summaryFr: "Mode grunge années 90." },
  { code: "SP43", category: "kit", nameEn: "Book Nook Kit", nameFr: "Kit Coin lecture", releaseYear: 2023, summaryEn: "Stackable bookshelves and cozy reading corners.", summaryFr: "Bibliothèques modulaires et coins lecture confortables." },
  { code: "SP44", category: "kit", nameEn: "Poolside Splash Kit", nameFr: "Kit À la piscine", releaseYear: 2023, summaryEn: "Colorful swimwear and poolside accessories.", summaryFr: "Maillots de bain colorés et accessoires de piscine." },
  { code: "SP45", category: "kit", nameEn: "Modern Luxe Kit", nameFr: "Kit Luxe moderne", releaseYear: 2023, summaryEn: "Art-deco-inspired luxury bedroom furnishings.", summaryFr: "Chambre luxueuse d'inspiration contemporaine." },
  { code: "SP47", category: "kit", nameEn: "Castle Estate Kit", nameFr: "Kit Châteaux de caractère", releaseYear: 2024, summaryEn: "Gothic stone walls, arches and castle build items.", summaryFr: "Architecture médiévale, arches et murs en pierre." },
  { code: "SP48", category: "kit", nameEn: "Goth Galore Kit", nameFr: "Kit Style gothique", releaseYear: 2024, summaryEn: "Contemporary gothic fashion and accessories.", summaryFr: "Mode et accessoires gothiques contemporains." },
  { code: "SP50", category: "kit", nameEn: "Urban Homage Kit", nameFr: "Kit Hommage urbain", releaseYear: 2024, summaryEn: "London 90s/2000s urban streetwear.", summaryFr: "Streetwear urbain inspiré des années 90 et 2000." },
  { code: "SP51", category: "kit", nameEn: "Party Essentials Kit", nameFr: "Kit Fête parfaite", releaseYear: 2024, summaryEn: "Party streamers, fog machine, disco ball and bars.", summaryFr: "Décorations festives, boule disco et bars." },
  { code: "SP52", category: "kit", nameEn: "Riviera Retreat Kit", nameFr: "Kit Détente sur la Riviera", releaseYear: 2024, summaryEn: "Mediterranean stone pool and patio furniture.", summaryFr: "Piscine et terrasse méditerranéennes." },
  { code: "SP53", category: "kit", nameEn: "Cozy Bistro Kit", nameFr: "Kit Bistrot charmant", releaseYear: 2024, summaryEn: "Vintage bistro seating, awnings and nectar bar.", summaryFr: "Bistrot vintage, auvents et bar à nectar." },
  { code: "SP54", category: "kit", nameEn: "Artist Studio Kit", nameFr: "Kit Atelier d'artiste", releaseYear: 2024, summaryEn: "Art studio easels, supplies and creative clutter.", summaryFr: "Atelier d'art, chevalets et fournitures créatives." },
  { code: "SP55", category: "kit", nameEn: "Storybook Nursery Kit", nameFr: "Kit Chambre d'enfant enchantée", releaseYear: 2024, summaryEn: "Heirloom storybook nursery furniture and toys.", summaryFr: "Chambre de bébé d'inspiration conte de fées." },
  { code: "SP56", category: "kit", nameEn: "Sweet Slumber Party Kit", nameFr: "Kit Soirée pyjama", releaseYear: 2024, summaryEn: "Cozy sleepwear and slumber party accessories.", summaryFr: "Pyjamas douillets et accessoires de soirée pyjama." },
  { code: "SP57", category: "kit", nameEn: "Cozy Kitsch Kit", nameFr: "Kit Kitsch cosy", releaseYear: 2024, summaryEn: "Mid-century colorful kitsch living room decor.", summaryFr: "Décoration mid-century colorée et kitsch." },
  {"code":"EP20","category":"expansion","nameEn":"Adventure Awaits","nameFr":"À l'aventure","releaseYear":2025,"summaryEn":"Custom getaways and outdoor group activities.","summaryFr":"Séjours personnalisés et activités collectives en plein air."},
  {"code":"EP21","category":"expansion","nameEn":"Royalty & Legacy","nameFr":"Héritage et royauté","releaseYear":2026,"summaryEn":"Royal dynasties, succession and court life.","summaryFr":"Dynasties royales, succession et vie de cour."},
  {"code":"SP58","category":"kit","nameEn":"Comfy Gamer Kit","nameFr":"Kit Bureau gaming cosy","releaseYear":2025,"summaryEn":"Gaming desk and cozy computer room furniture.","summaryFr":"Bureau gaming et mobilier pour espace informatique."},
  {"code":"SP59","category":"kit","nameEn":"Secret Sanctuary Kit","nameFr":"Kit Boudoir secret","releaseYear":2025,"summaryEn":"Elegant dressing and private relaxation space.","summaryFr":"Mobilier élégant pour dressing et espace intime."},
  {"code":"SP60","category":"kit","nameEn":"Casanova Cave Kit","nameFr":"Kit Repaire de Casanova","releaseYear":2025,"summaryEn":"Modern lounge and bachelor-style furnishings.","summaryFr":"Mobilier contemporain pour salon et espace détente."},
  {"code":"SP61","category":"kit","nameEn":"Refined Living Room Kit","nameFr":"Kit Salon élégant","releaseYear":2025,"summaryEn":"Refined living room furniture.","summaryFr":"Mobilier de salon raffiné."},
  {"code":"SP62","category":"kit","nameEn":"Business Chic Kit","nameFr":"Kit Chic professionnel","releaseYear":2025,"summaryEn":"Professional wardrobe and accessories.","summaryFr":"Tenues professionnelles et accessoires."},
  {"code":"SP63","category":"kit","nameEn":"Sleek Bathroom Kit","nameFr":"Kit Salle de bain sophistiquée","releaseYear":2025,"summaryEn":"Contemporary bathroom furniture.","summaryFr":"Mobilier contemporain de salle de bain."},
  {"code":"SP64","category":"kit","nameEn":"Sweet Allure Kit","nameFr":"Kit Adorables détails","releaseYear":2025,"summaryEn":"Romantic clothing and accessories.","summaryFr":"Vêtements et accessoires romantiques."},
  {"code":"SP65","category":"kit","nameEn":"Restoration Workshop Kit","nameFr":"Kit Atelier de bricolage","releaseYear":2025,"summaryEn":"Workshop furnishings and tools as decor.","summaryFr":"Mobilier d'atelier et outils décoratifs."},
  {"code":"SP66","category":"kit","nameEn":"Golden Years Kit","nameFr":"Kit Âge d'or","releaseYear":2025,"summaryEn":"Clothing and accessories for older Sims.","summaryFr":"Vêtements et accessoires pour Sims âgés."},
  {"code":"SP67","category":"kit","nameEn":"Kitchen Clutter Kit","nameFr":"Kit Accessoires de cuisine","releaseYear":2025,"summaryEn":"Everyday kitchen accessories.","summaryFr":"Accessoires de cuisine du quotidien."},
  {"code":"SP68","category":"kit","nameEn":"SpongeBob’s House Kit","nameFr":"Kit Maison de Bob l'éponge","releaseYear":2025,"summaryEn":"SpongeBob-inspired home furnishings.","summaryFr":"Mobilier inspiré de la maison de Bob l'éponge."},
  {"code":"SP69","category":"kit","nameEn":"Autumn Apparel Kit","nameFr":"Kit Tenues d'automne","releaseYear":2025,"summaryEn":"Autumn clothing and accessories.","summaryFr":"Vêtements et accessoires d'automne."},
  {"code":"SP70","category":"kit","nameEn":"SpongeBob Kid’s Room Kit","nameFr":"Kit Chambre d'enfant Bob l'éponge","releaseYear":2025,"summaryEn":"SpongeBob-themed children's room decor.","summaryFr":"Décoration de chambre d'enfant sur le thème Bob l'éponge."},
  {"code":"SP71","category":"kit","nameEn":"Grange Mudroom Kit","nameFr":"Kit Entrée bien rangée","releaseYear":2025,"summaryEn":"Entryway storage and mudroom furniture.","summaryFr":"Rangements et mobilier d'entrée."},
  {"code":"SP72","category":"kit","nameEn":"Essential Glam Kit","nameFr":"Kit Maquillage glamour","releaseYear":2025,"summaryEn":"Makeup and beauty styling.","summaryFr":"Maquillage et mise en beauté."},
  {"code":"SP73","category":"kit","nameEn":"Modern Retreat Kit","nameFr":"Kit Refuge moderne","releaseYear":2025,"summaryEn":"Modern relaxation space furnishings.","summaryFr":"Mobilier moderne pour espace de détente."},
  {"code":"SP74","category":"kit","nameEn":"Garden to Table Kit","nameFr":"Kit Du jardin à l'assiette","releaseYear":2025,"summaryEn":"Garden and kitchen-inspired furnishings.","summaryFr":"Mobilier inspiré du jardin et de la cuisine."},
  {"code":"SP75","category":"kit","nameEn":"Wonderland Playroom Kit","nameFr":"Kit Salle de jeu au pays des merveilles","releaseYear":2026,"summaryEn":"Whimsical children's playroom furnishings.","summaryFr":"Mobilier ludique pour salle de jeu."},
  {"code":"SP76","category":"kit","nameEn":"Silver Screen Style Kit","nameFr":"Kit Styles classiques du cinéma","releaseYear":2026,"summaryEn":"Classic cinema-inspired fashion.","summaryFr":"Mode inspirée des classiques du cinéma."},
  {"code":"SP77","category":"kit","nameEn":"Tea Time Solarium Kit","nameFr":"Kit Thé au soleil","releaseYear":2026,"summaryEn":"Sunroom furniture and tea-time decor.","summaryFr":"Mobilier de véranda et décoration pour le thé."},
  {"code":"SP78","category":"kit","nameEn":"Lady Bridgerton’s Masquerade Ball Fashion Kit","nameFr":"Kit Styles du bal masqué de Lady Bridgerton","releaseYear":2026,"summaryEn":"Bridgerton-inspired formal ball fashion.","summaryFr":"Tenues de bal inspirées de Bridgerton."},
  {"code":"SP79","category":"kit","nameEn":"Lady Bridgerton’s Masquerade Ballroom Kit","nameFr":"Kit Salle de bal de Lady Bridgerton","releaseYear":2026,"summaryEn":"Bridgerton-inspired ballroom decor.","summaryFr":"Décoration de salle de bal inspirée de Bridgerton."},
  {"code":"SP80","category":"kit","nameEn":"Music Den Kit","nameFr":"Kit Atelier de musique","releaseYear":2026,"summaryEn":"Music room furniture and decor.","summaryFr":"Mobilier et décoration d'espace musical."},
  {"code":"SP81","category":"kit","nameEn":"Prairie Dreams Kit","nameFr":"Kit Plaines oniriques","releaseYear":2025,"summaryEn":"Prairie-inspired furnishings and decor.","summaryFr":"Mobilier et décoration d'inspiration champêtre."},
  {"code":"SP82","category":"kit","nameEn":"Yard Charm Kit","nameFr":"Kit Cour et jardin","releaseYear":2026,"summaryEn":"Outdoor yard decor.","summaryFr":"Décoration de cour et de jardin."},
  {"code":"SP83","category":"kit","nameEn":"Mean Girls Capsule Kit","nameFr":"Kit Collection capsule Mean Girls","releaseYear":2026,"summaryEn":"Fashion inspired by Mean Girls.","summaryFr":"Mode inspirée de Mean Girls."},
  {"code":"SP84","category":"kit","nameEn":"Clueless Capsule Kit","nameFr":"Kit Collection capsule Clueless","releaseYear":2026,"summaryEn":"Fashion inspired by Clueless.","summaryFr":"Mode inspirée de Clueless."},
  {"code":"SP85","category":"kit","nameEn":"Walk-In Closet Kit","nameFr":"Kit Dressing de rêve","releaseYear":2026,"summaryEn":"Walk-in wardrobe furnishings.","summaryFr":"Mobilier de dressing."},
  {"code":"SP86","category":"kit","nameEn":"Writer’s Room Kit","nameFr":"Kit Coin d'écriture","releaseYear":2026,"summaryEn":"Writing room furnishings.","summaryFr":"Mobilier d'espace d'écriture."},
  {"code":"SP87","category":"kit","nameEn":"Coach RePurposed Capsule","nameFr":"Collection capsule Coach RePurposed","releaseYear":2026,"summaryEn":"Upcycled fashion and accessories.","summaryFr":"Vêtements et accessoires de mode upcyclés."},
];

const PACK_MAP = new Map<string, Sims4PackMetadata>(
  PACK_ENTRIES.map((entry) => [entry.code.toUpperCase(), entry])
);

export function lookupSims4Pack(code: string): Sims4PackMetadata | null {
  return PACK_MAP.get(code.trim().toUpperCase()) ?? null;
}

export function inferPackCategoryFromCode(code: string): Sims4PackCategory | null {
  const normalized = code.trim().toUpperCase();
  if (normalized.startsWith("EP")) return "expansion";
  if (normalized.startsWith("GP")) return "game";
  if (normalized.startsWith("FP")) return "free";
  if (normalized.startsWith("SP")) {
    return lookupSims4Pack(normalized)?.category ?? null;
  }
  return null;
}

export function formatPackDisplayName(code: string, locale: Locale): string {
  const meta = lookupSims4Pack(code);
  if (!meta) return code;
  return locale === "fr" ? meta.nameFr : meta.nameEn;
}

export function formatPackSummary(code: string, locale: Locale): string | null {
  const meta = lookupSims4Pack(code);
  if (!meta) return null;
  return locale === "fr" ? meta.summaryFr : meta.summaryEn;
}

export function packCategoryLabelKey(category: Sims4PackCategory | null):
  | "Expansion Pack"
  | "Game Pack"
  | "Stuff Pack"
  | "Kit"
  | "Free Pack"
  | "Pack" {
  if (category === "expansion") return "Expansion Pack";
  if (category === "game") return "Game Pack";
  if (category === "stuff") return "Stuff Pack";
  if (category === "kit") return "Kit";
  if (category === "free") return "Free Pack";
  return "Pack";
}
