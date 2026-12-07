# Efergy

## Présentation

Cette intégration amène les compteurs d'énergie **Efergy** (Engage Hub, Elite, e2 avec un hub Engage) dans
Gladys. Elle lit l'**API cloud Efergy Engage** avec un jeton d'application de votre compte Engage, comme
l'intégration Home Assistant `efergy`, et crée un appareil Gladys pour votre foyer :

- la **puissance en direct** du foyer, et la puissance de chaque capteur quand le hub en a plusieurs (une
  deuxième pince, une voie de production) ;
- l'**énergie** et le **coût** du jour, de la semaine et du mois ;
- la **prévision** du mois (énergie et coût) et le **budget mensuel** réglé dans Engage ;
- l'état **en ligne** du hub, et l'heure de son **dernier relevé**.

Elle propose aussi un **widget** de tableau de bord, deux **déclencheurs de scène** (puissance au-dessus
d'un seuil, hub hors ligne) et une **action de scène** (le bilan d'énergie, avec une phrase toute prête
pour un message). L'intégration est en **lecture seule** : elle ne change rien sur votre hub ni dans votre
compte Engage.

> **Développée sans le matériel** : cette intégration a été écrite à partir de la bibliothèque libre
> `pyefergy` et des vraies réponses de l'API publiées dans ses tests, sans hub Efergy ni compte Engage.
> Vos retours sont les bienvenus sur le forum Gladys ou dans les issues GitHub.
>
> Cette intégration n'est pas affiliée à Efergy.

## Prérequis

- Gladys Assistant **5.1.0** ou plus récent.
- Un hub Efergy relié à **Efergy Engage** (les relevés apparaissent dans l'application ou le portail web
  Engage).
- Un **jeton d'application** du compte Engage : dans le portail web Engage, ouvrez **Settings**, puis **App
  tokens**, et ajoutez un jeton.
- Un accès Internet depuis Gladys : les relevés viennent du cloud Efergy (`engage.efergy.com`).

## Configuration

1. Dans Gladys, ouvrez **Intégrations**, cherchez **Efergy** (ou utilisez **Installer depuis GitHub** avec
   `https://github.com/guim31/gladys-efergy`) et installez-la.
2. Dans la **Configuration** de l'intégration, renseignez :
   - **Jeton d'application** : le jeton généré dans Engage ;
   - **Devise affichée** : la devise du tarif de votre compte Engage (euro par défaut). Efergy calcule
     lui-même les coûts ; Gladys affiche seulement cette devise à côté ;
   - **Intervalle de rafraîchissement de la puissance** : de 30 secondes à 5 minutes (1 minute par défaut,
     voir [Quotas de l'API](#quotas-de-lapi)) ;
   - **Langue des noms et des messages** : la langue des noms du nouvel appareil et de la phrase de
     l'action de scène (français par défaut).
3. Cliquez sur **Tester la connexion** : le message donne le nombre de hubs et de capteurs de puissance.
4. Ouvrez l'onglet **Découverte** et ajoutez l'appareil **Efergy**. Rien n'est lu avant qu'il soit ajouté.

Le jeton est stocké dans la configuration Gladys de l'intégration ; il n'apparaît jamais dans les logs.

## Appareil

Le foyer devient un appareil, nommé **Efergy**.

| Fonctionnalité        | Type Gladys                     | Unité  | Rafraîchie            |
| --------------------- | ------------------------------- | ------ | --------------------- |
| Puissance             | Capteur d'énergie, puissance    | W      | à l'intervalle        |
| Énergie du jour       | Capteur d'énergie, énergie      | kWh    | toutes les 10 minutes |
| Énergie de la semaine | Capteur d'énergie, énergie      | kWh    | toutes les 10 minutes |
| Énergie du mois       | Capteur d'énergie, énergie      | kWh    | toutes les 10 minutes |
| Coût du jour          | Monnaie                         | devise | toutes les 10 minutes |
| Coût de la semaine    | Monnaie                         | devise | toutes les 10 minutes |
| Coût du mois          | Monnaie                         | devise | toutes les 10 minutes |
| Prévision mois (kWh)  | Capteur d'énergie, énergie      | kWh    | toutes les 10 minutes |
| Prévision mois (coût) | Monnaie                         | devise | toutes les 10 minutes |
| Budget mensuel        | Monnaie                         | devise | toutes les 10 minutes |
| Hub en ligne          | Entrée (1 = en ligne)           |        | à l'intervalle        |
| Dernier relevé        | Texte (`2026-12-07 14:32`)      |        | à l'intervalle        |
| Capteur `<sid>`       | Capteur d'énergie, puissance    | W      | à l'intervalle        |
| Production `<sid>`    | Production d'énergie, puissance | W      | à l'intervalle        |

- Le jour, la semaine et le mois sont ceux d'Efergy, dans le fuseau horaire de Gladys. Ces totaux
  repartent de 0 à chaque nouvelle période : ils sont publiés comme des valeurs d'**énergie**, pas comme un
  index, pour que le suivi d'énergie de Gladys ne les compte pas deux fois.
- Les coûts, la prévision et le budget demandent un **tarif** et un **budget** réglés dans Engage ; sans
  eux, ces fonctionnalités restent vides.
- Les fonctionnalités **capteur** n'existent que si le hub a **plusieurs** capteurs de puissance : une par
  capteur, nommée d'après son identifiant Efergy (`sid`). Un capteur muet depuis 10 minutes garde sa
  dernière valeur.
- **Hub en ligne** passe à 0 quand le dernier relevé a plus de 10 minutes, ou quand le cloud Efergy ne
  joint plus le hub ; la puissance n'est alors plus rafraîchie.

### Devise

Gladys connaît trois unités monétaires : l'euro, la livre sterling et le dollar (tout dollar).
L'intégration écrit une ligne de log quand Efergy calcule les coûts dans une autre devise que celle
configurée.

## Widget

Widget **Efergy** : dans le tableau de bord, ajoutez un widget, choisissez **Efergy** et sélectionnez le
foyer dans ses réglages. Il affiche la puissance en direct et l'énergie du jour (elles suivent chaque
relevé), les coûts du jour et du mois, la prévision du mois, le budget mensuel en jauge (vert, orange dès
80 %, rouge dès 100 %), et l'état du hub avec l'heure de son dernier relevé. Le réglage **Masquer** retire
les coûts, la prévision, le budget ou l'état du hub.

## Déclencheurs de scène

Dans l'éditeur de scènes, déclencheurs « Intégrations » :

- **Efergy : puissance au-dessus d'un seuil** : choisissez le foyer et un seuil (500 W à 12 kW). La scène
  démarre **une fois** quand la puissance franchit le seuil en montant, et ne peut redémarrer qu'après une
  baisse de 10 % sous le seuil. Jamais au premier relevé après un démarrage. Variables : la puissance (W) et
  le seuil (W). Contrairement à un déclencheur d'appareil « Puissance supérieure à 3000 W », il ne se
  redéclenche pas à chaque relevé tant que la puissance reste haute.
- **Efergy : hub hors ligne** : la scène démarre une fois quand le hub n'envoie plus de relevé (10 minutes
  sans relevé, ou le cloud ne joint plus le hub). Variables : l'heure du dernier relevé et les minutes sans
  relevé.

## Action de scène

**Efergy : bilan d'énergie** (dans les actions « Intégrations » de l'éditeur de scènes) lit les totaux
(vieux d'une minute au plus) et les donne à la suite de la scène :

| Résultat                 |
| ------------------------ |
| Énergie du jour (kWh)    |
| Coût du jour             |
| Énergie du mois (kWh)    |
| Coût du mois             |
| Prévision du mois (coût) |
| Budget dépensé (%)       |
| Puissance actuelle (W)   |
| Phrase de résumé         |

La phrase donne « Aujourd'hui : 38,21 kWh (5,27 €). Ce mois-ci : 402,75 kWh (58,90 €). Prévision du
mois : 107,54 €. 23,6 % du budget dépensé. » dans la langue de la configuration. Un résultat qu'Efergy ne
donne pas (pas de tarif, pas de budget) reste vide ; sans aucune énergie, l'action échoue (la scène
continue).

## Exemples de scènes

- **Trop de puissance** : déclencheur **Efergy : puissance au-dessus d'un seuil** à 6 kW → envoyer un
  message « 6 kW tirés ({{puissance}} W) : le four et la pompe à chaleur en même temps ? ».
- **Hub muet** : déclencheur **Efergy : hub hors ligne** → envoyer un message « Le hub Efergy est muet
  depuis {{dernier relevé}} ».
- **Bilan de la semaine** : chaque dimanche à 20 h → **Efergy : bilan d'énergie** → envoyer la phrase de
  résumé.
- **Surveillance du budget** : chaque jour à 21 h → **Efergy : bilan d'énergie** → « Continuer seulement
  si » le budget dépensé dépasse 90 → envoyer un message.

## Quotas de l'API

Engage compte les appels d'un jeton par jour (erreur « calls per day allowed limit »), sans publier la
limite. L'intégration Home Assistant lit ses capteurs toutes les 30 secondes. Cette intégration reste en
dessous :

- la puissance en direct : un appel par intervalle (1 minute par défaut, 30 secondes au moins), plus un
  pour les capteurs quand le hub en a plusieurs ;
- l'énergie, les coûts, la prévision et le budget : 8 appels toutes les 10 minutes (ou à l'intervalle s'il
  est plus long) ;
- le foyer (hubs et capteurs) au démarrage, toutes les 6 heures et à la demande (onglet Découverte, Tester
  la connexion) ; rien avant que l'appareil soit ajouté ;
- après un `HTTP 429`, **aucun appel** pendant le délai demandé par Efergy (`Retry-After`), ou une pause
  qui double à chaque refus, jusqu'à 30 minutes ;
- après la limite du jour, une pause d'une heure, qui double jusqu'à 6 heures ;
- après un jeton refusé, aucun appel jusqu'à un nouvel enregistrement de la configuration.

À 1 minute, cela fait environ 2 600 appels par jour (4 000 avec plusieurs capteurs). L'intégration ne lit
que les données de votre foyer, avec votre jeton, comme l'application Engage.

## Dépannage

- **« Efergy refuse le jeton »** : générez un nouveau jeton dans Engage (Settings, App tokens), collez-le,
  enregistrez.
- **« Le jeton a atteint sa limite d'appels du jour »** : choisissez un intervalle plus long ; les relevés
  reprennent seuls après la pause.
- **« Le cloud Efergy ne répond pas »** : l'intégration réessaie à chaque intervalle ; vérifiez l'accès
  Internet de Gladys et qu'Engage fonctionne dans son application.
- **« Hub en ligne » à 0** : le hub n'envoie rien à Efergy (alimentation, câble réseau, piles de
  l'émetteur) ; vérifiez l'application Engage.
- **Coûts vides** : réglez un tarif dans Engage. **Budget vide** : réglez un budget mensuel dans Engage.

Les logs de l'intégration ne montrent que le démarrage, la connexion, les problèmes et leur fin. Chaque
relevé apparaît au niveau debug (`LOG_LEVEL=debug`).

## Limites

- **Cloud uniquement** : l'intégration utilise l'API Efergy Engage ; la radio locale des émetteurs n'est
  pas lue.
- **Lecture seule** : rien n'est pilotable depuis Gladys, le budget et le tarif se règlent dans Engage.
- La prévision du mois suit la réponse `getForecast` d'Efergy, dont la forme mensuelle n'a pas pu être
  vérifiée sur un vrai compte.
- Le gaz, la température et les autres voies qui ne sont pas de la puissance ne sont pas lus.
- **Développée sans le matériel** : les valeurs ont été vérifiées sur les réponses publiées de l'API
  seulement, et le cloud Efergy était injoignable pendant l'écriture. Vos retours sont les bienvenus.
