# Les nouveautés de Polytour

Les nouveautés pour les joueurs, les plus récentes en premier. Ces notes décrivent ce
qui est déjà dans le jeu, sans les pull requests encore ouvertes. Les versions et les
dates sont celles des mises à jour du jeu, indépendamment des tags et des publications
sur GitHub. Ce fichier dit en français la même chose que [CHANGELOG.md](CHANGELOG.md),
note pour note ; ses titres restent en anglais et le jeu les traduit.

## [Unreleased]

## [0.12.0] - 2026-12-31

### Added

- Tout le jeu se joue maintenant en allemand, en espagnol et en italien, en plus
  du français et de l’anglais. Il s’ouvre dans la langue de votre navigateur, et
  vous pouvez en changer dans les réglages, même pendant une partie. Dans une
  même salle, chacun peut utiliser sa langue.

### Changed

- La langue se choisit maintenant dans une liste, où chaque langue porte son
  propre nom.

### Fixed

- Le cadre orange autour d’une case consultée disparaît quand vous fermez sa
  fiche. Il restait sur le plateau jusqu’à ce que vous consultiez une autre case.
- Avec les graphismes Grille-pain, les pions ne passent plus devant les panneaux
  ouverts sur le plateau, comme votre salle et le carnet de voyage. Ils cachaient
  certains de leurs boutons.
- Avec les graphismes Grille-pain, le plateau de la page d’accueil et du salon garde
  sa forme sur un écran large. Il s’étirait sur toute la fenêtre.
- Sur un petit téléphone, le nom des bots qu’un ami peut remplacer n’est plus
  coupé à une seule lettre.

## [0.11.3] - 2026-12-27

### Changed

- Quand le chef de salle active Streamer, le code de la salle est maintenant masqué sur
  l'écran de tous les joueurs, plus seulement sur le sien. Chacun peut toujours maintenir
  le bouton en forme d'œil pour le voir, et votre propre choix Streamer ne change pas pour
  vos autres salles.

### Fixed

- Demander une pause, ou l’accepter, n’échoue plus quand quelqu’un joue au même
  moment.
- Sur une télé dont la page a été rechargée pendant une pause, le bouton pour
  reprendre la partie s’affiche désormais toujours quand le dernier téléphone s’en va.
- Dans un navigateur mis en plein écran avec F11, le bouton « Plein écran » des réglages
  vidéo et du mode TV semblait ne rien faire. Il vous indique maintenant la touche pour en
  sortir, car une page ne peut pas le faire elle-même.
- Sur iPhone et iPad, le titre « Centre du plateau » de la page d'accueil ne dépasse plus
  du bord droit de l'écran.

## [0.11.2] - 2026-12-26

### Fixed

- Les iPhone et les iPad jouent maintenant la musique et les bruitages, avec le
  plateau comme en mode TV.
- Le haut-parleur qui coupe le son est maintenant parmi les outils d'une partie
  sur téléphone, derrière les trois points.

## [0.11.1] - 2026-12-25

### Changed

- La musique fonctionne maintenant comme une radio : tout le monde entend le même morceau
  au même moment, dans votre salle comme dans toutes les autres. Si vous arrivez en
  retard, rechargez la page ou remettez le son, vous retombez là où en sont les autres.
- Les dés, les pions et l’argent bougent de façon plus fluide sur un ordinateur : pendant
  qu’ils bougent, le plateau est maintenant dessiné à chaque image de l’écran, au lieu
  d’une sur deux.
- Le plateau 3D demande moins de travail à la carte graphique pour la même image : un peu
  moins en Élevé, et bien moins en Faible et en Potato PC.
- Le jeu s’arrête moins longtemps quand le tour passe et quand une carte d’achat s’ouvre.
- Le jeu se charge plus vite quand vous y revenez : votre navigateur garde ce qui n’a pas
  changé.
- Quand rien ne s’est passé à la table depuis 20 minutes, le jeu ne garde plus l’écran
  allumé. Le prochain coup le garde de nouveau allumé.
- Devant une télé, chaque joueur peut maintenant fermer une carte ou une annonce pour tout
  le monde, dès qu’elle est restée un instant à l’écran, avec « Passer » sur son téléphone
  ou avec OK sur la télécommande. Les dés, les déplacements et la roue du début se jouent
  toujours en entier.
- En mode TV, les téléphones jouent maintenant aussi la musique et les bruitages. Pour
  couper le son, ouvrez le menu pause et touchez le haut-parleur en haut à gauche du menu.
  Les volumes sont dans ses réglages.
- La musique des téléphones rejoint celle de la télé en une ou deux secondes, même quand la
  télé commence un morceau en retard.
- Une salle créée en mode TV donne maintenant 60 secondes pour chaque choix au lieu de 30,
  le temps de regarder le plateau puis votre téléphone. Le chef de salle peut toujours
  changer cette durée.
- Quand tout le monde joue avec une télé et des téléphones, les bots répondent aussi plus
  vite après une carte passée.
- Quand le dernier joueur connecté s’en va, la partie se met en pause tout de suite, sur la
  télé aussi. Si quelqu’un revient dans la minute, elle reprend toute seule avec le temps
  qui restait ; après, un appui suffit pour la reprendre.
- Le pion d’un joueur hors ligne ou absent reste maintenant debout, avec des couleurs plus
  éteintes, au lieu d’être couché sur le côté. Celui d’un joueur en faillite reste debout
  aussi, en gris foncé.

### Fixed

- Sur une télé, les prix et les noms des cases ne pâlissent plus un instant, les dés
  gardent leurs points quand ils changent de couleur, et les maisons ne s’enfoncent plus
  dans le plateau.
- Pendant une partie, l’économiseur d’écran d’une télé ne devrait plus se lancer tout seul.
- Sur une télé au navigateur plus ancien, la coche d’une vente retrouve sa bonne taille.
- Le jeu ne marque plus de pause au moment où le premier championnat commence.
- Sur une télé, la musique ne devrait plus se couper et revenir par petits bouts. Les
  morceaux se suivent maintenant avec un court silence, et si la télé arrête la musique,
  elle reprend toute seule après quelques secondes.
- Devant une télé, la roue du début tourne toujours en entier, même si le plateau met du
  temps à charger, et les téléphones ne donnent plus le premier joueur avant qu’elle
  s’arrête. Ils attendent aussi la télé pour annoncer un lancer ou une carte.
- Sur une télé, le plateau ne devrait plus se défaire un instant : l’argent, le stade, les
  maisons, les pions et les cases devraient rester en place. Une ombre peut encore
  clignoter brièvement.

## [0.11.0] - 2026-12-25

### Added

- Affichez le plateau sur une télé. Ouvrez `polytour.fun/tv` dans son navigateur, puis
  lancez une nouvelle partie ou tapez le code d’une salle. Les personnes autour la
  rejoignent en scannant le code à l’écran.
- Utilisez votre téléphone comme manette devant la télé : vos choix, vos villes et votre
  argent sont sur votre téléphone, et le plateau reste sur le grand écran.
- Jouez une partie entière sur votre téléphone, en portrait ou en paysage, où que vous
  soyez. S’il a été verrouillé, fermé ou a changé de réseau, il retrouve sa place.
- Mélangez tout dans une même partie : une télé, des téléphones, des ordinateurs, des
  joueurs qui partagent un écran, des bots et des amis à distance.
- Ajoutez votre téléphone à votre propre place, même en pleine partie : touchez « Mode TV »
  en haut, puis scannez le code. Votre ordinateur et votre téléphone jouent alors tous les
  deux pour vous.
- Faites d’un ordinateur branché à une télé le grand écran, et répondez avec votre
  téléphone. Si le téléphone se déconnecte, l’ordinateur reprend vos réponses.
- Avec Streamer, maintenez un bouton pour montrer le code de la salle et ses codes QR, sur
  un ordinateur, un téléphone ou une télé. Ils se cachent dès que vous relâchez.
- Si vous avez fermé l’onglet ou quitté une partie qui continue, l’accueil vous propose de
  la reprendre pendant 7 jours, et vous retrouvez votre place. Entrer le code de la salle
  avec le même nom marche aussi. Sur un ordinateur partagé, fermez cette proposition avec
  sa croix pour que personne d’autre ne prenne votre place.
- Quand tous les joueurs sont partis, qu’ils aient quitté ou perdu la connexion, la partie
  se met maintenant en pause toute seule au bout d’une minute. Elle les attend 7 jours, avec
  tout le temps qui restait. Avant, son chrono continuait et la salle pouvait disparaître
  pendant la nuit.
- Grille-pain, un nouveau choix sous Potato PC dans Réglages > Vidéo > Graphismes, pour les
  ordinateurs que même Potato PC fait souffrir. Il remplace le plateau 3D par un joli
  plateau en 2D, où vous suivez toujours chaque pion case par case.
- La fortune de chaque joueur (argent et propriétés) reste maintenant affichée sur une
  plaque sous son pion, par exemple 7,4 M. Passez la souris sur la plaque pour voir le
  montant exact.
- Le chef de salle peut maintenant choisir le pion de chaque bot dans le salon, avec le
  bouton en haut à gauche de sa carte. Si un autre bot a ce pion, les deux
  l’échangent. Le pion choisi par une personne reste le sien.

### Changed

- La carte Bouclier protège maintenant une propriété pendant vos 3 prochains tours de
  plateau. Pendant ce temps, aucun adversaire ne peut la racheter, et aucun tremblement
  de terre, coupure de courant, vente forcée ou échange de terrain ne peut la viser.
  Avant, elle se brisait à la première attaque et ne bloquait pas les rachats. Sélectionnez
  la propriété pour voir combien de tours il reste.
- Une carte utile qui n’a aucune cible vous rapporte maintenant 100 k. Par exemple, Coup
  de pouce ou Mécène quand vous n’avez aucune ville à améliorer, ou Tremblement de terre
  quand il n’y a rien à toucher.
- La carte Grand tour indique maintenant clairement ce que vous touchez : 1,5 fois le
  salaire choisi pour la salle, avec les deux montants.
- Les parties et les salles déjà ouvertes gardent leur ancien Bouclier et leurs cartes.
  Elles acceptent aussi les télés et les téléphones.
- Toutes les animations sont maintenant toujours jouées, même sur les ordinateurs qui en
  demandent moins. La page Accessibilité et son réglage Réduire les animations
  disparaissent. Seuls Potato PC et Grille-pain montrent des images fixes à la place, et la
  roue qui tire au sort le premier joueur y tourne aussi.
- Le plateau en 2D, affiché aussi quand un navigateur ne sait pas dessiner en 3D, montre
  maintenant les dés, et d’un coup d’œil à qui appartient chaque case : elle prend la
  couleur de son propriétaire, avec ses maisons ou son Hôtel, et des repères clairs
  signalent les festivals, le championnat, les boucliers et les coupures de courant.
- Avec Streamer, la salle reste verrouillée : le chef de salle accepte chaque personne qui
  arrive, et chaque télé aussi.
- Les boutons du haut ont de nouvelles icônes et des noms plus courts : « Mode TV »,
  « Streamer » et « Manuel ».
- Sur téléphone et tablette, la vue s’approche du pion qui bouge, puis revient au plateau
  entier.
- Une nouvelle page Jeu, dans les réglages, réunit Streamer, le zoom du plateau,
  le verrouillage de la vue et la Vue par défaut. La page Vidéo garde les graphismes, le
  centre du plateau et le plein écran.
- Les bots reçoivent maintenant un nom au hasard quand vous les ajoutez, parmi 48, et
  jamais celui de quelqu’un déjà à la table.
- Le bouton qui change un pion montre maintenant un pion, au lieu d’une flèche qui faisait
  penser à « annuler ».
- Il n’y a plus de limite de salles par jour partagée entre tous les joueurs. Chaque
  connexion internet a maintenant la sienne : 100 salles d’un coup, puis une de plus
  par minute. Une LAN a largement de quoi jouer, et quelqu’un qui abuse ne bloque plus
  tout le monde.

### Fixed

- Avec Potato PC et sur le plateau en 2D, un coup ne saute plus à son résultat. Les dés
  restent visibles et le pion s’arrête sur chaque case de son trajet, au même rythme que
  chez les autres joueurs.
- Sur un ordinateur qui affiche le plateau très lentement, les dés et les pions ne prennent
  plus un grand retard sur les autres joueurs.
- Quand une salle n’existe plus, le jeu indique maintenant qu’elle a expiré et vous
  ramène à l’accueil, au lieu de vous proposer de vous reconnecter.
- Au début d’une partie, chacun a son propre pion dès la première image. Un joueur déplacé
  dans un autre coin, ou un bot ajouté pour compléter la table, pouvait en montrer un
  mauvais pendant un instant.
- Une case située sous l’annonce du championnat ouvre sa carte quand vous cliquez
  dessus, au lieu de ne rien faire jusqu’à la fin de l’annonce.
- Les pions sont maintenant debout dans le menu pause, au lieu d’être couchés sur le côté.
- Au clavier, fermer le choix du pion vous ramène au bouton utilisé, et non plus en
  haut de la page.

## [0.10.1] - 2026-12-24

### Changed

- L’argent que vous payez pour quitter l’île, organiser un championnat ou régler les
  impôts vole maintenant vers cette case du plateau. Seuls les paiements des cartes
  Surprise passent encore par la banque du Départ.

### Fixed

- L’image d’un lien partagé suit maintenant le jeu au lieu de rester une ancienne.

## [0.10.0] - 2026-12-24

### Added

- Chaque pays a sa propre maison : un toit mansardé en France, des colombages en
  Allemagne, un chalet en bois en Suisse, des tuiles courbes en Corée et au Japon, etc.

### Changed

- Les hôtels des vingt villes sont de nouveaux modèles très détaillés : la cathédrale de
  Milan, le château de Naples, le pont de Porto, les entrepôts de Hambourg et tous les
  autres.
- Les bâtiments ressemblent maintenant à des pièces en bois peint, avec des ombres
  douces et des touches dorées, dans la même lumière que les pions. Les cartes des villes
  et la fenêtre d'achat montrent les mêmes.
- Le grand hôtel et le monument des anciennes parties enregistrées ont aussi ce nouveau
  style. Leurs règles ne changent pas.

## [0.9.2] - 2026-12-24

### Added

- Passez sur la maison sous un joueur, ou cliquez dessus, pour éclairer toutes
  ses propriétés sur le plateau.
- Gardez le bouton « Lancer » appuyé pour charger votre lancer : les dés
  reculent, volent plus haut et laissent une traînée plus longue à votre
  couleur. Toute la table le voit, et le résultat reste au hasard.
- Quand un joueur choisit la cible d’une carte, ou vend des propriétés pour
  payer une dette, une grande annonce dit à toute la table ce qui va se passer.

### Changed

- Toutes les cartes Surprise et les trois doubles de suite s’affichent
  maintenant en grand pour tout le monde. Un achat trop cher devient une petite
  note à côté du joueur, et vous dit combien il vous manque.
- Les bots vendent maintenant en une fois tout ce qu’il faut pour une dette,
  comme vous pouvez le faire.
- Quand un joueur fait faillite, celui à qui il doit de l’argent reçoit
  maintenant seulement ce qui reste, ventes comprises : la banque n’ajoute plus
  la différence. Les salles déjà ouvertes gardent l’ancienne règle.
- Vendre des propriétés pour payer une dette a maintenant sa propre image.

### Fixed

- À partir de cinq joueurs, le carnet de voyage ne cache plus personne.
- Le bruit des pas suit maintenant le pion sur les longs déplacements, comme le
  Tour du monde.
- Les pions ne sortent plus de leur rond dans les grandes annonces.

## [0.9.1] - 2026-12-24

### Added

- Racheter une ville fait maintenant sonner la caisse, comme un achat, et construire des
  maisons ou un hôtel s’entend : quatre petits coups de marteau.
- Six nouveaux pions au choix : une montgolfière, un voilier, une locomotive à vapeur,
  un scooter, un globe et une pile de valises.

### Changed

- L’avion du Tour du monde d’un autre joueur s’entend maintenant jusqu’au bout, comme le
  vôtre.
- Quand le tour change, les dés font un petit saut et tournent sur eux-mêmes en prenant la
  couleur du joueur suivant, au lieu d’en changer d’un seul coup.
- Chaque pion est maintenant une vraie pièce de jeu, laquée dans votre couleur avec des
  détails dorés. La voiture, le canard, le haut-de-forme, le chat, le chien et le
  dinosaure ont été resculptés.
- Les petits visages ont disparu. Un pion montre son humeur en bougeant : il saute quand
  vous gagnez, penche quand ça va mal et se couche pendant une pause.
- L'accueil montre les pions en plus grand, posés sur le bord du panneau de nouvelle
  partie.
- La casquette, le bonnet, le magicien, la fusée, le robot et le bateau ne sont plus
  proposés. Dans une partie déjà commencée, chacun est remplacé par un des nouveaux
  pions, et personne ne se retrouve avec le même qu'un autre joueur.
- Un pion seul sur une case se tient maintenant au milieu, et non plus au bord. Quand
  d’autres le rejoignent, ils se font de la place, jusqu’à huit, puis se resserrent quand
  l’un d’eux repart. Un pion en chemin contourne ceux qui attendent.
- Le prix d’un Tour du monde va maintenant à la case Tour du monde, et non plus à la banque
  du Départ.

### Fixed

- Les pas d’un pion ont tous le même volume. De temps en temps, l’un d’eux était beaucoup
  plus fort que les autres.
- L’ombre des dés les touche à nouveau : il n’y a plus de trait clair entre un dé et son
  ombre.
- La liste des villes s’ouvre de nouveau quand vous cliquez dessus, pour le championnat, un
  Tour du monde ou une carte. Elle disparaît une fois la seule ville possible choisie.
- La barre qui montre combien de temps un message reste affiché ne dépasse plus des coins
  arrondis de son bouton. Les rayons du message continuent jusque dans sa pointe.
- Le jeu s'ouvre désormais toujours avec une connexion sécurisée : personne sur le
  même Wi-Fi ne peut lire votre session et jouer à votre place. Si votre partie était
  ouverte à une adresse qui commence par `http://`, revenez avec le code de la salle.
- Les pages du jeu n'exécutent plus que le code du jeu, et un autre site ne peut plus
  afficher le jeu dans sa propre page.

## [0.9.0] - 2026-12-24

### Added

- Une salle accueille maintenant jusqu’à huit joueurs, sur le même plateau et aux mêmes
  prix.
- Un ami peut rejoindre une partie déjà commencée. Il prend la place d’un bot ou d’un
  joueur absent, avec son argent, ses villes, ses cartes et son tour, si le chef de salle
  accepte.
- Le jeu a maintenant de la musique et des bruitages : un air avant la partie, cinq
  morceaux pendant, et de vrais sons courts pour les dés, les pions, les ventes et les
  loyers. Un bouton coupe tout, et la musique et les bruitages ont chacun leur volume.
- Un Tour du monde commence par le carillon de la cabine, puis un avion passe juste
  au-dessus de vous.
- Choisissez ce qui remplit le centre du plateau, à l’accueil ou dans les réglages Vidéo,
  même en pleine partie. Le jardin est proposé d’office ; Ville 3D, Classique, Carte, Tapis
  et Ciel sont les autres choix, et chaque joueur garde le sien.
- Choisissez votre pion au salon : douze figurines, dont un chien, un chat, une fusée et un
  dinosaure. Deux joueurs n’ont jamais le même.
- Dans les nouvelles salles, s’arrêter exactement sur le Départ vous fait aussi rejouer. Une
  étiquette à côté du bouton des dés dit toujours pourquoi vous rejouez.
- Une nouvelle règle permet de jouer sans hôtels : les villes s’arrêtent à trois maisons.
- Les ordinateurs lents ont leurs graphismes : Potato PC. Le plateau reste en 3D et
  entièrement jouable, avec moins de décor et moins d’animations.
- Un joueur est considéré comme absent après une minute hors ligne ou sans réponse. Le jeu
  lui demande d’abord s’il est toujours là, et un clic suffit pour garder sa place.
- Quand quelqu’un vend pour payer une dette, ou choisit une destination, une ville hôte ou
  une cible, tout le monde voit quelle case il regarde.
- Une grande image peinte prévient tout le monde quand un joueur fait faillite. Une autre
  vous explique pourquoi trois doubles de suite vous envoient sur l’Île paisible.
- Le chef de salle peut retirer un joueur du salon. La salle se verrouille alors, et il
  décide qui entre ensuite.
- Ces notes se lisent maintenant en français comme en anglais, depuis la toute première
  version. Elles suivent la langue du jeu.

### Changed

- Tout le jeu a un nouveau style : de gros boutons qui s’enfoncent quand vous cliquez, un
  nouveau lettrage, des icônes redessinées, un nouveau logo et un ciel rayonnant.
- Le plateau a l’air dessiné, avec des couleurs franches et joyeuses, et il est plus grand.
  Les pions, les maisons, le stade, l’aéroport et l’île sont tous nouveaux.
- L’hôtel de chaque ville est maintenant un bâtiment célèbre de cette ville, et une plage
  achetée reçoit un bungalow sur pilotis, tous deux à la couleur de leur propriétaire. Les
  salles enregistrées sur le tout premier plateau gardent leur ancien hôtel.
- Les pions se tiennent maintenant sur les cases. Seul le joueur dont c’est le tour est
  bien visible ; les autres sont transparents, pour lire tous les noms et tous les prix.
- Les cases s’enfoncent un peu sous le pion qui avance et remontent derrière lui, l’une
  après l’autre comme les touches d’un piano.
- Le plateau de l’accueil est vivant comme en pleine partie : la coupe tourne, les drapeaux
  et l’avion bougent, et dans la Ville 3D aussi les voitures, le bateau et la grande roue.
- Une partie s’ouvre plus vite, car le jeu la prépare pendant que vous êtes à l’accueil.
- En partie, les joueurs sont des portraits ronds dans les coins du plateau. L’anneau autour
  d’un portrait est le chronomètre de son tour, et ce que le joueur paie ou reçoit s’affiche
  dessus.
- Les décisions montent du bas du plateau comme une main de cartes, avec le prix et le loyer
  de chaque niveau de construction. Pendant une vente forcée, le prix de chacune de vos
  propriétés est accroché dessus.
- Vos cartes, vos impôts et vos achats trop chers prennent tout l’écran un court instant.
  Ceux des autres sont annoncés dans une petite note à côté de leur portrait.
- Le salon montre huit places bien claires, avec une carte par joueur et un code de salle
  que vous copiez en un clic. Une nouvelle salle ne contient que vous, et vous y ajoutez des
  bots où vous voulez.
- Pendant une vente forcée, vous pouvez choisir plusieurs propriétés et les vendre d’un seul
  coup.
- Une fois la dette d’une vente forcée réglée, le gros bouton devient « Continuer la
  partie », et un petit bouton permet de vendre encore si vous choisissez une autre ville.
- La fin de partie montre le champion sur un podium, avec le classement final. Un bouton
  range le podium : vous revoyez le plateau terminé, avec les cases gagnantes éclairées.
- Toutes les cartes Surprise et les cases spéciales ont de nouvelles images peintes. Cliquez
  sur une case spéciale, comme le Départ, l’Île paisible ou le Tour du monde, pour voir les
  quelques chiffres qui comptent.
- La ville du championnat porte une coupe dorée avec son multiplicateur de loyer, et le haut
  de l’écran donne toujours son nom.
- Les bots construisent toujours, comme les joueurs : la règle « Les bots peuvent
  construire » a disparu.
- Dans les nouvelles salles, une Coupure de courant s’arrête dès que le propriétaire de la
  ville repasse par le Départ, au lieu de durer trois tours.
- Quand un joueur a toutes les villes d’un pays, le jeu parle maintenant partout de
  monopole, et la carte de chaque ville rappelle qu’il double le loyer.
- Les couleurs des joueurs se distinguent beaucoup mieux, et chaque loyer est écrit sur la
  couleur de son propriétaire.
- L’argent à côté du plateau est fait de pièces, de billets, de lingots d’argent et de
  lingots d’or. Les piles grandissent et fondent à chaque paiement.
- La roue qui désigne le premier joueur montre le portrait de chacun, donne à tous la même
  chance et se ferme toute seule.
- Quand vous tournez le plateau, il s’arrête sur la vue en diagonale la plus proche, et les
  dés restent devant vous.
- Les réglages sont plus simples : des catégories avec une icône à gauche, et une ligne par
  réglage. Le mode streamer est maintenant dans Accessibilité, avec un raccourci à l’accueil.
- La durée d’une nouvelle partie est maintenant limitée à un jour, et une partie peut
  toujours être illimitée. Une partie illimitée que tout le monde a quittée est gardée une
  semaine.
- Le logo de Polytour et le nom du studio, Rusutsu Studios®, sont imprimés sur les côtés du
  plateau.
- Les salles ouvertes avant cette mise à jour reçoivent le nouveau style, et gardent leurs
  quatre places et leurs règles. Un ami peut aussi y remplacer un bot ou un joueur absent.

### Fixed

- Vous pouvez toujours revenir dans une salle, même après plusieurs coupures ou
  rechargements de suite.
- Une pause pendant un lancer garde le lancer : les dés et le pion repartent quand vous
  reprenez la partie, et vous gardez tout votre temps pour choisir.
- Les dés ne s’enfoncent plus dans le plateau en roulant.
- Les règles changées pendant une coupure de connexion sont envoyées au retour de la salle,
  au lieu de laisser le bouton Démarrer la partie grisé.
- Quand une salle a expiré, ou quand son chef vous refuse l’entrée, le message ramène à
  l’accueil au lieu de proposer une reconnexion impossible.

## [0.8.0] - 2026-10-08

### Added

- Choisissez des bots Facile, Moyen ou Difficile avant de créer une salle, puis réglez
  le niveau de chacun dans le salon. Leur niveau reste visible pendant la partie. Les
  bots faciles laissent parfois passer une construction ou un rachat ; les bots
  difficiles calculent mieux. À tous les niveaux, ils suivent les mêmes règles et
  lancent les mêmes dés au hasard.
- Jouez sans limite de temps. Une partie illimitée se termine par une des victoires
  activées ou quand il ne reste qu’un joueur ; chaque tour garde son chronomètre. Vous
  pouvez aussi saisir une durée de partie précise, ou un temps de décision de 10 à
  60 secondes.
- Zoomez sur le plateau avec la molette, les touches + et - ou deux doigts, faites-le
  glisser pour le tourner, et glissez avec Maj pour le déplacer. Votre zoom est retenu,
  la vue peut être verrouillée, et un bouton recentre le plateau en douceur. Avec les
  animations réduites, la vue revient d’un coup.
- Une image prévient tout le monde quand un joueur n’a pas de quoi acheter une propriété
  libre ou racheter une ville. Elle montre le joueur, la propriété, le prix et son
  argent. Continuer ou Échap la ferme avant la fin de ses quatre secondes.

### Changed

- S’arrêter exactement sur le Départ rapporte 150 % du salaire : 600 000 avec le salaire
  habituel de 400 000. Passer le Départ sans s’y arrêter rapporte le salaire normal. La
  carte Grand tour donne aussi ce bonus. Les parties créées avant cette mise à jour
  gardent leur salaire d’origine.
- Une roue commune désigne au hasard le premier joueur. On joue ensuite dans le sens des
  aiguilles d’une montre, sans les places vides ni les joueurs éliminés. Les parties en
  cours gardent leur ordre de jeu.
- Dans les nouvelles parties, les festivals sont le plus souvent répartis entre
  plusieurs pays. Plusieurs festivals dans un même pays restent possibles, mais rares.
- Les préférences personnelles et les règles de la salle se trouvent dans un seul panneau
  Réglages, au salon comme en partie. Le chef de salle change les règles avant de
  commencer ; pendant la partie, tout le monde peut les lire sans les modifier.
- La langue, les graphismes, la taille du plateau, le plein écran, le mode streamer et
  les animations réduites sont réunis dans les Réglages. Vos choix sont enregistrés sur
  cet appareil et partagés entre les onglets du navigateur. Le son reste à venir.
- Le plateau passe maintenant par Lyon, Marseille et Paris ; Naples, Milan et Rome ;
  Hambourg et Berlin ; Genève et Zurich. Les plages sont les Seychelles, les Maldives,
  Bora Bora et Hawaï. Les prix, les loyers et la place des cases ne changent pas ; les
  anciens plateaux gardent leurs destinations d’origine.
- Les petites maisons deviennent des cottages, avec un toit à la couleur du propriétaire,
  une cheminée, des portes et des fenêtres visibles de tous les côtés du plateau.
- La carte Bateau de secours remplace la carte Liberté, avec un bateau et une bouée en
  dessin. Elle libère tous les joueurs bloqués sur l’île sans déplacer leurs pions. Les
  parties enregistrées continuent avec la carte sous son nouveau nom.

### Fixed

- L’explication du niveau des bots s’affiche au survol et au clavier, même quand les
  règles sont en lecture seule. Échap la ferme.
- Dans les réglages rapides, les noms et les valeurs sont mieux espacés. Comment jouer a
  une icône de livre, et les boutons Recentrer le plateau et Mode streamer expliquent
  leur rôle au survol ou au clavier.
- Tourner ou zoomer le plateau n’empêche plus de cliquer sur les propriétés ni sur le
  bouton Lancer. Pincer le pavé tactile zoome le plateau sans agrandir toute la page ;
  les raccourcis de zoom du navigateur marchent toujours. Un nouveau geste interrompt le
  retour à la vue par défaut.
- L’aperçu du plateau à l’accueil, dans les invitations et au salon occupe toute la place
  disponible sur ordinateur.

## [0.7.5] - 2026-10-05

### Changed

- Version de maintenance. Le jeu et les règles des salles ne changent pas.

## [0.7.4] - 2026-10-05

### Added

- Mettez une partie solo en pause et reprenez-la avec le même temps de tour et de partie.
  À plusieurs, tous les joueurs humains doivent accepter ; une salle peut demander une
  pause toutes les cinq minutes.
- Nouvelles cartes Surprise, dont Vent arrière, Coupure de courant, Vente forcée,
  Bouclier, Mécène et Rejouez. Supporters peut vous envoyer payer le loyer de la ville du
  championnat ; Cadeau vous fait donner une ville à l’adversaire le plus pauvre.
- Gardez une carte d’évasion pour quitter l’île sans payer à un prochain tour. Les cartes
  gardées s’affichent à côté de votre argent et de votre nom ; survolez une petite carte
  ou allez-y au clavier pour la lire.
- Un terrain nu porte un drapeau à la couleur de son propriétaire dès l’achat.
- Le mode streamer cache le code de la salle et les codes d’invitation quand vous
  partagez votre écran.

### Changed

- Les nouvelles parties se jouent avec 36 cartes Surprise, autant de bonnes que de
  mauvaises. Contrôle fiscal vous envoie au centre des impôts, et Détour vous fait
  reculer de 1 à 6 cases. Les parties en cours gardent leurs cartes de départ.
- Chaque carte Surprise a son dessin et une courte explication. Les bonnes cartes ont un
  cadre doré, les mauvaises un cadre en bois. Comment jouer donne tous les détails.
- Tremblement de terre secoue la ville touchée, Coupure de courant la plonge dans le noir,
  et Échange de terrain montre les couleurs des nouveaux propriétaires. Le carnet de
  voyage nomme les propriétés et les joueurs concernés.
- Ouvrez le carnet de voyage depuis son icône dans la barre d’outils : un historique
  court, avec des icônes d’action, les noms en couleur et les doubles bien signalés.
- À la première visite, le jeu suit la langue de votre navigateur, français ou anglais.
  Une langue déjà choisie passe en premier.

### Fixed

- Votre choix de réduire les animations est gardé après un rechargement, même s’il
  diffère du réglage de votre système.
- L’aperçu des cartes gardées montre les dessins actuels, y compris la carte d’évasion.
- Quand un joueur quitte le salon ou en est retiré, les places se resserrent, sans perdre
  le chef de salle, la reconnexion ni les joueurs sur le même écran.
- Sur l’île, le jeu explique les actions indisponibles et le nombre de lancers ratés qui
  restent avant la libération automatique.
- L’accueil, le salon et les réglages s’adaptent mieux aux écrans d’ordinateur. Dans la
  barre de l’accueil, la langue, les graphismes et le mode streamer ont des boutons
  assortis.
- Les pages introuvables proposent clairement un retour à l’accueil.

## [0.7.3] - 2026-10-04

### Changed

- Version de maintenance. Le jeu et les règles des salles ne changent pas.

## [0.7.2] - 2026-10-04

### Changed

- Version de maintenance. Le jeu et les règles des salles ne changent pas.

## [0.7.1] - 2026-10-04

### Changed

- La victoire des quatre plages est une option, désactivée d’office dans les nouvelles
  salles. Les parties en cours gardent leurs conditions de victoire.
- Les réglages du chef de salle s’enregistrent quand il ferme la fenêtre des réglages.
- La case de départ a une flèche plus claire et s’appelle Départ en français.

## [0.7.0] - 2026-10-04

### Added

- Construisez aussitôt après avoir racheté une ville : jusqu’à deux maisons avant votre
  premier tour complet, trois ensuite, ou un hôtel si la ville a trois maisons et que
  les conditions sont réunies.

### Changed

- Posséder les quatre plages rapporte un loyer de 200 000. La carte de la propriété montre
  ce quatrième niveau. Les parties en cours gardent leurs loyers et leurs règles de
  construction.

### Fixed

- Une fois le total des dés affiché, votre destination reste entourée de votre couleur
  pendant tout le trajet et la décision qui suit.

## [0.6.1] - 2026-10-04

### Fixed

- Les achats, les constructions, les ventes, les impôts et les frais de voyage s’animent
  sur la propriété ou la case concernée.
- Le salaire s’affiche dès que votre pion passe le Départ, Tour du monde compris, sans
  attendre la fin du trajet.

## [0.6.0] - 2026-10-04

### Added

- Le Départ a une petite banque et le montant du salaire y est imprimé. Des billets
  animés aident à suivre les paiements de la banque et les échanges de propriétés.

## [0.5.2] - 2026-10-04

### Added

- Choisissez si trois doubles de suite envoient un joueur sur l’île. La règle est activée
  d’office ; sans elle, le troisième double se joue normalement.

## [0.5.1] - 2026-10-04

### Changed

- Dans les nouvelles parties, les festivals n’ont lieu que dans les villes. Les parties en
  cours gardent leurs règles de festival.

### Fixed

- Une action indisponible explique pourquoi au survol ou au clavier : argent manquant,
  condition de construction ou reconnexion en cours.
- Les cartes Surprise et les avis d’impôts laissent à tout le monde le temps de lire avant
  la décision suivante.
- Passez du français à l’anglais avec le bouton qui montre un globe et la langue.
- Réduisez une décision en un petit onglet qui garde son compte à rebours et votre choix.
- L’entrée dans une salle et sa préparation montrent leur avancement sur place.

## [0.5.0] - 2026-10-03

### Added

- Les réglages de la salle résument les conditions de victoire activées et expliquent
  l’effet des cadeaux entre joueurs sur la faillite et les ventes forcées.

### Fixed

- Les longs réglages défilent, et leurs boutons de fermeture restent visibles sur un écran
  peu haut.

## [0.4.4] - 2026-10-03

### Changed

- Nouveaux textes d’accueil en français et en anglais, avec les créateurs et le lien du
  projet à jour.

## [0.4.3] - 2026-10-03

### Fixed

- Au salon, le plateau remplit son aperçu au lieu de s’afficher dans une bande trop basse.

## [0.4.2] - 2026-10-03

### Fixed

- Quitter le salon libère vos places et passe le rôle de chef à un autre joueur, même avec
  des joueurs sur le même écran ou des personnes qui attendent une place.

## [0.4.1] - 2026-10-03

### Changed

- Dans le menu pause, les graphismes se règlent sur Élevé ou Faible, sans ambiguïté.
- Le chef de salle choisit son successeur parmi les portraits des joueurs.
- La fiche d’une propriété a moins de boutons, pour mieux lire ses détails.

## [0.4.0] - 2026-10-03

### Added

- Polytour a des icônes pour le navigateur et l’écran d’accueil, une image de partage et
  des descriptions de recherche en français et en anglais. Les salles privées
  n’apparaissent pas dans les résultats de recherche.

## [0.3.1] - 2026-10-03

### Changed

- Les villes en festival sont décorées de guirlandes de fanions colorés, et la ville du
  championnat garde ses projecteurs.
- Deux pays ont chacun leur pavé de béton, pour mieux les distinguer.

## [0.3.0] - 2026-10-03

### Added

- Cliquez sur la version en bas de l’accueil pour lire l’historique du jeu.

### Changed

- Le coin du Championnat a un stade, avec un trophée qui tourne et des lumières à la
  couleur de l’organisateur. Le Tour du monde a un aéroport, une tour de contrôle et un
  avion qui décolle.

## [0.2.0] - 2026-10-03

### Added

- Jouer ouvre un salon avec trois bots. Vos amis entrent avec le code de la salle et
  peuvent prendre la place d’un bot avant le début de la partie.
- Le chef de salle peut verrouiller la salle, accepter les nouveaux venus, passer son
  rôle, donner la place d’un bot à quelqu’un qui attend et ramener tout le monde au salon.
- Plusieurs joueurs peuvent partager un ordinateur : chaque décision indique à qui est le
  tour. Si vous arrivez en cours de partie, vous pouvez regarder en attendant une place.
- Les réglages personnels comprennent les graphismes et les animations réduites. Le son
  est annoncé comme à venir.
- Le choix des graphismes, Élevé ou Faible, allège l’affichage sur les vieux PC.

### Changed

- Dans les nouvelles salles, le Tour du monde va aussi sur vos propres propriétés, en plus
  des propriétés libres. Les parties en cours gardent leurs destinations.
- Les longs trajets suivent le chemin du plateau et montrent le salaire au passage du
  Départ. Le choix d’une destination du Tour du monde indique le salaire que vous
  toucherez.
- Chaque pays a sa couleur et son pavé. Sur une ville, le nom et les bâtiments sont
  séparés de la bande du prix ou du loyer ; les plages ont un sol de sable.
- Les couleurs des joueurs sont les mêmes sur les pions, les propriétés et les menus. La
  route est marquée plus légèrement, pour mieux lire les noms et les prix.
- Après un retard ou une reconnexion, les animations se rattrapent toutes seules.

### Fixed

- Un lien d’invitation ne demande que votre pseudo et vous rend votre place. Si l’entrée
  échoue, vous pouvez réessayer ou revenir à l’accueil.
- Le tirage des cartes Surprise ne dépend ni des informations visibles en début de partie,
  ni des tirages précédents.

## [0.1.0] - 2026-10-03

### Added

- Premier prototype jouable sur ordinateur : salles privées de 2 à 4 joueurs, bots,
  plateau 3D de 32 cases, jeu en français et en anglais, et retour dans une partie
  enregistrée.
- Achetez des villes et des plages, construisez des maisons et des hôtels, payez les
  loyers et vendez des propriétés pour régler vos dettes. Ouvrez une propriété pour voir
  son propriétaire, son prix et son loyer.
- Découvrez les cartes Surprise, l’Île paisible, le Championnat et le Tour du monde.
  Choisissez les propriétés directement sur le plateau pour voyager, organiser le
  championnat ou régler une vente forcée.
- Jouez sur un plateau rangé par pays, avec les couleurs des propriétaires, des bungalows
  sur les plages, une ville qui grandit au centre et un compte à rebours à côté de chaque
  joueur.
- Les nouvelles parties suivent l’économie de référence et les victoires choisies dans les
  réglages. Les parties déjà enregistrées gardent leurs règles et leur économie de départ.
