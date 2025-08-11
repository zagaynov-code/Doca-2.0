import { addReaction as addCommentReaction } from './commentController.js';
import { addReactionToSuggestion } from './suggestions/suggestionUI.js';
import { updateDocumentInState } from './state.js';
import * as supabaseClient from './supabaseClient.js';
import { renderInitialDocList } from './sidebarController.js';

let menuElement = null;
let searchInputElement = null;
let scrollAreaElement = null;
let removeIconButton = null;
let isVisible = false;
let positionAnchorElement = null;
let currentTargetId = null;
let currentTargetType = 'comment';
let currentParentId = null;
let currentEmojiIndex = -1;

let clickOutsideListener = null;
let keydownListener = null;

const emojiData = [
    {
        name: "Недавние",
        id: "recent",
        emojis: []
    },
    {
        name: "Смайлики и люди",
        id: "smileys_people",
        emojis: [
            { emoji: "😀", keywords: ["улыбка", "радость", "лицо"] }, { emoji: "😃", keywords: ["улыбка", "счастье"] }, { emoji: "😄", keywords: ["смех", "радость"] }, { emoji: "😁", keywords: ["ухмылка", "зубы"] }, { emoji: "😆", keywords: ["смех", "глаза"] }, { emoji: "😅", keywords: ["смех", "пот"] }, { emoji: "🤣", keywords: ["кататься по полу от смеха", "лол"] }, { emoji: "😂", keywords: ["слезы радости", "смех"] }, { emoji: "🙂", keywords: ["легкая улыбка"] }, { emoji: "🙃", keywords: ["перевернутое лицо", "ирония"] }, { emoji: "😉", keywords: ["подмигивание"] }, { emoji: "😊", keywords: ["улыбка с румянцем", "счастье"] }, { emoji: "😇", keywords: ["ангел", "нимб"] }, { emoji: "🥰", keywords: ["влюбленное лицо", "сердечки"] }, { emoji: "😍", keywords: ["глаза-сердечки", "любовь"] }, { emoji: "🤩", keywords: ["звездные глаза", "восторг"] }, { emoji: "😘", keywords: ["воздушный поцелуй"] }, { emoji: "😗", keywords: ["целующее лицо"] }, { emoji: "😚", keywords: ["целующее лицо с закрытыми глазами"] }, { emoji: "😙", keywords: ["целующее лицо с улыбкой"] }, { emoji: "😋", keywords: ["облизывается", "вкусно"] }, { emoji: "😛", keywords: ["дразнит", "язык"] }, { emoji: "😜", keywords: ["подмигивает и дразнит"] }, { emoji: "🤪", keywords: ["сумасшедшее лицо"] }, { emoji: "😝", keywords: ["дразнит с зажмуренными глазами"] }, { emoji: "🤑", keywords: ["денежное лицо", "богатство"] }, { emoji: "🤗", keywords: ["объятия"] }, { emoji: "🤭", keywords: ["рука у рта", "секрет"] }, { emoji: "🤫", keywords: ["тише", "секрет"] }, { emoji: "🤔", keywords: ["думает", "размышление"] }, { emoji: "🤐", keywords: ["рот на замке", "молчу"] }, { emoji: "🤨", keywords: ["бровь вверх", "подозрение"] }, { emoji: "😐", keywords: ["нейтральное лицо"] }, { emoji: "😑", keywords: ["без выражения"] }, { emoji: "😶", keywords: ["без рта", "молчание"] }, { emoji: "😏", keywords: ["ухмылка", "самодовольство"] }, { emoji: "😒", keywords: ["не впечатлен", "скука"] }, { emoji: "🙄", keywords: ["закатывает глаза"] }, { emoji: "😬", keywords: ["гримаса", "неловкость"] }, { emoji: "🤥", keywords: ["лжец", "пиноккио"] }, { emoji: "😌", keywords: ["облегчение"] }, { emoji: "😔", keywords: ["задумчивость", "грусть"] }, { emoji: "😪", keywords: ["сонливость"] }, { emoji: "🤤", keywords: ["слюни"] }, { emoji: "😴", keywords: ["спит"] }, { emoji: "😷", keywords: ["маска", "болезнь"] }, { emoji: "🤒", keywords: ["термометр", "болезнь"] }, { emoji: "🤕", keywords: ["повязка", "травма"] }, { emoji: "🤢", keywords: ["тошнота"] }, { emoji: "🤮", keywords: ["рвота"] }, { emoji: "🤧", keywords: ["чихание"] }, { emoji: "🥵", keywords: ["жарко"] }, { emoji: "🥶", keywords: ["холодно"] }, { emoji: "🥴", keywords: ["пьяное лицо"] }, { emoji: "😵", keywords: ["головокружение"] }, { emoji: "🤯", keywords: ["взрыв мозга", "шок"] }, { emoji: "🤠", keywords: ["ковбой"] }, { emoji: "🥳", keywords: ["праздник"] }, { emoji: "😎", keywords: ["крутой", "очки"] }, { emoji: "🤓", keywords: ["ботаник", "очки"] }, { emoji: "🧐", keywords: ["монокль", "расследование"] }, { emoji: "😕", keywords: ["смущение"] }, { emoji: "😟", keywords: ["беспокойство"] }, { emoji: "🙁", keywords: ["легкая грусть"] }, { emoji: "☹️", keywords: ["грусть"] }, { emoji: "😮", keywords: ["удивление"] }, { emoji: "😯", keywords: ["тихое удивление"] }, { emoji: "😲", keywords: ["изумление"] }, { emoji: "😳", keywords: ["покраснел", "смущение"] }, { emoji: "🥺", keywords: ["умоляющее лицо"] }, { emoji: "😦", keywords: ["хмурое лицо с открытым ртом"] }, { emoji: "😧", keywords: ["страдание"] }, { emoji: "😨", keywords: ["страх"] }, { emoji: "😰", keywords: ["тревога", "холодный пот"] }, { emoji: "😥", keywords: ["грусть с потом"] }, { emoji: "�", keywords: ["плач"] }, { emoji: "😭", keywords: ["рыдание"] }, { emoji: "😱", keywords: ["крик", "ужас"] }, { emoji: "😖", keywords: ["смятение"] }, { emoji: "😣", keywords: ["настойчивость", "страдание"] }, { emoji: "😞", keywords: ["разочарование"] }, { emoji: "😓", keywords: ["пот", "грусть"] }, { emoji: "😩", keywords: ["усталость"] }, { emoji: "😫", keywords: ["сильная усталость"] }, { emoji: "🥱", keywords: ["зевота"] }, { emoji: "😤", keywords: ["пар из носа", "злость"] }, { emoji: "😡", keywords: ["ярость"] }, { emoji: "😠", keywords: ["злость"] }, { emoji: "🤬", keywords: ["ругательства"] }, { emoji: "😈", keywords: ["чертенок", "улыбка"] }, { emoji: "👿", keywords: ["черт", "злость"] }, { emoji: "💀", keywords: ["череп", "смерть"] }, { emoji: "💩", keywords: ["какашка"] }, { emoji: "🤡", keywords: ["клоун"] }, { emoji: "👹", keywords: ["огр"] }, { emoji: "👺", keywords: ["гоблин"] }, { emoji: "👻", keywords: ["привидение"] }, { emoji: "👽", keywords: ["инопланетянин"] }, { emoji: "👾", keywords: ["космический монстр"] }, { emoji: "🤖", keywords: ["робот"] }
        ]
    },
    {
        name: "Животные и природа",
        id: "animals_nature",
        emojis: [
            { emoji: "🙈", keywords: ["обезьяна", "не вижу"] }, { emoji: "🙉", keywords: ["обезьяна", "не слышу"] }, { emoji: "🙊", keywords: ["обезьяна", "не говорю"] }, { emoji: "💥", keywords: ["взрыв", "столкновение"] }, { emoji: "💫", keywords: ["головокружение", "звезды"] }, { emoji: "💦", keywords: ["капли", "пот", "вода"] }, { emoji: "💨", keywords: ["ветер", "дым"] }, { emoji: "🐵", keywords: ["обезьяна", "лицо"] }, { emoji: "🐒", keywords: ["обезьяна"] }, { emoji: "🦍", keywords: ["горилла"] }, { emoji: "🦧", keywords: ["орангутан"] }, { emoji: "🐶", keywords: ["собака", "лицо"] }, { emoji: "🐕", keywords: ["собака"] }, { emoji: "🦮", keywords: ["собака-поводырь"] }, { emoji: "🐕‍🦺", keywords: ["служебная собака"] }, { emoji: "🐩", keywords: ["пудель"] }, { emoji: "🐺", keywords: ["волк"] }, { emoji: "🦊", keywords: ["лиса"] }, { emoji: "🦝", keywords: ["енот"] }, { emoji: "🐱", keywords: ["кошка", "лицо"] }, { emoji: "🐈", keywords: ["кошка"] }, { emoji: "🦁", keywords: ["лев"] }, { emoji: "🐯", keywords: ["тигр", "лицо"] }, { emoji: "🐅", keywords: ["тигр"] }, { emoji: "🐆", keywords: ["леопард"] }, { emoji: "🐴", keywords: ["лошадь", "лицо"] }, { emoji: "🐎", keywords: ["лошадь"] }, { emoji: "🦄", keywords: ["единорог"] }, { emoji: "🦓", keywords: ["зебра"] }, { emoji: "🦌", keywords: ["олень"] }, { emoji: "🐮", keywords: ["корова", "лицо"] }, { emoji: "🐂", keywords: ["бык"] }, { emoji: "🐃", keywords: ["буйвол"] }, { emoji: "🐄", keywords: ["корова"] }, { emoji: "🐷", keywords: ["свинья", "лицо"] }, { emoji: "🐖", keywords: ["свинья"] }, { emoji: "🐗", keywords: ["кабан"] }, { emoji: "🐽", keywords: ["пятачок"] }, { emoji: "🐏", keywords: ["баран"] }, { emoji: "🐑", keywords: ["овца"] }, { emoji: "🐐", keywords: ["коза"] }, { emoji: "🐪", keywords: ["верблюд"] }, { emoji: "🐫", keywords: ["двугорбый верблюд"] }, { emoji: "🦙", keywords: ["лама"] }, { emoji: "🦒", keywords: ["жираф"] }, { emoji: "🐘", keywords: ["слон"] }, { emoji: "🦏", keywords: ["носорог"] }, { emoji: "🦛", keywords: ["бегемот"] }, { emoji: "🐭", keywords: ["мышь", "лицо"] }, { emoji: "🐁", keywords: ["мышь"] }, { emoji: "🐀", keywords: ["крыса"] }, { emoji: "🐹", keywords: ["хомяк"] }, { emoji: "🐰", keywords: ["кролик", "лицо"] }, { emoji: "🐇", keywords: ["кролик"] }, { emoji: "🐿️", keywords: ["белка"] }, { emoji: "🦔", keywords: ["еж"] }, { emoji: "🦇", keywords: ["летучая мышь"] }, { emoji: "🐻", keywords: ["медведь"] }, { emoji: "🐨", keywords: ["коала"] }, { emoji: "🐼", keywords: ["панда"] }, { emoji: "🦥", keywords: ["ленивец"] }, { emoji: "🦦", keywords: ["выдра"] }, { emoji: "🦨", keywords: ["скунс"] }, { emoji: "🦘", keywords: ["кенгуру"] }, { emoji: "🦡", keywords: ["барсук"] }, { emoji: "🐾", keywords: ["следы лап"] }, { emoji: "🦃", keywords: ["индейка"] }, { emoji: "🐔", keywords: ["курица"] }, { emoji: "🐓", keywords: ["петух"] }, { emoji: "🐣", keywords: ["цыпленок вылупляется"] }, { emoji: "🐤", keywords: ["цыпленок"] }, { emoji: "🐥", keywords: ["цыпленок спереди"] }, { emoji: "🐦", keywords: ["птица"] }, { emoji: "🐧", keywords: ["пингвин"] }, { emoji: "🕊️", keywords: ["голубь"] }, { emoji: "🦅", keywords: ["орел"] }, { emoji: "🦆", keywords: ["утка"] }, { emoji: "🦢", keywords: ["лебедь"] }, { emoji: "🦉", keywords: ["сова"] }, { emoji: "🦩", keywords: ["фламинго"] }, { emoji: "🦚", keywords: ["павлин"] }, { emoji: "🦜", keywords: ["попугай"] }, { emoji: "🐸", keywords: ["лягушка"] }, { emoji: "🐊", keywords: ["крокодил"] }, { emoji: "🐢", keywords: ["черепаха"] }, { emoji: "🦎", keywords: ["ящерица"] }, { emoji: "🐍", keywords: ["змея"] }, { emoji: "🐲", keywords: ["дракон", "лицо"] }, { emoji: "🐉", keywords: ["дракон"] }, { emoji: "🦕", keywords: ["зауропод"] }, { emoji: "🦖", keywords: ["тираннозавр"] }, { emoji: "🐳", keywords: ["кит"] }, { emoji: "🐋", keywords: ["кит"] }, { emoji: "🐬", keywords: ["дельфин"] }, { emoji: "🐟", keywords: ["рыба"] }, { emoji: "🐠", keywords: ["тропическая рыба"] }, { emoji: "🐡", keywords: ["рыба-шар"] }, { emoji: "🦈", keywords: ["акула"] }, { emoji: "🐙", keywords: ["осьминог"] }, { emoji: "🐚", keywords: ["ракушка"] }
        ]
    },
    {
        name: "Еда и напитки",
        id: "food_drink",
        emojis: [
            { emoji: "🍇", keywords: ["виноград"] }, { emoji: "🍈", keywords: ["дыня"] }, { emoji: "🍉", keywords: ["арбуз"] }, { emoji: "🍊", keywords: ["мандарин"] }, { emoji: "🍋", keywords: ["лимон"] }, { emoji: "🍌", keywords: ["банан"] }, { emoji: "🍍", keywords: ["ананас"] }, { emoji: "🥭", keywords: ["манго"] }, { emoji: "🍎", keywords: ["красное яблоко"] }, { emoji: "🍏", keywords: ["зеленое яблоко"] }, { emoji: "🍐", keywords: ["груша"] }, { emoji: "🍑", keywords: ["персик"] }, { emoji: "🍒", keywords: ["вишня"] }, { emoji: "🍓", keywords: ["клубника"] }, { emoji: "🥝", keywords: ["киви"] }, { emoji: "🍅", keywords: ["помидор"] }, { emoji: "🥥", keywords: ["кокос"] }, { emoji: "🥑", keywords: ["авокадо"] }, { emoji: "🍆", keywords: ["баклажан"] }, { emoji: "🥔", keywords: ["картофель"] }, { emoji: "🥕", keywords: ["морковь"] }, { emoji: "🌽", keywords: ["кукуруза"] }, { emoji: "🌶️", keywords: ["острый перец"] }, { emoji: "🥒", keywords: ["огурец"] }, { emoji: "🥬", keywords: ["листовой салат"] }, { emoji: "🥦", keywords: ["брокколи"] }, { emoji: "🧄", keywords: ["чеснок"] }, { emoji: "🧅", keywords: ["лук"] }, { emoji: "🍄", keywords: ["гриб"] }, { emoji: "🥜", keywords: ["арахис"] }, { emoji: "🌰", keywords: ["каштан"] }, { emoji: "🍞", keywords: ["хлеб"] }, { emoji: "🥐", keywords: ["круассан"] }, { emoji: "🥖", keywords: ["багет"] }, { emoji: "🥨", keywords: ["крендель"] }, { emoji: "🥯", keywords: ["бейгл"] }, { emoji: "🥞", keywords: ["блины"] }, { emoji: "🧇", keywords: ["вафли"] }, { emoji: "🧀", keywords: ["сыр"] }, { emoji: "🍖", keywords: ["мясо на кости"] }, { emoji: "🍗", keywords: ["куриная ножка"] }, { emoji: "🥩", keywords: ["кусок мяса"] }, { emoji: "🥓", keywords: ["бекон"] }, { emoji: "🍔", keywords: ["гамбургер"] }, { emoji: "🍟", keywords: ["картофель фри"] }, { emoji: "🍕", keywords: ["пицца"] }, { emoji: "🌭", keywords: ["хот-дог"] }, { emoji: "🥪", keywords: ["сэндвич"] }, { emoji: "🌮", keywords: ["тако"] }, { emoji: "🌯", keywords: ["буррито"] }, { emoji: "🥙", keywords: ["шаурма"] }, { emoji: "🧆", keywords: ["фалафель"] }, { emoji: "🥚", keywords: ["яйцо"] }, { emoji: "🍳", keywords: ["яичница"] }, { emoji: "🥘", keywords: ["паэлья"] }, { emoji: "🍲", keywords: ["суп"] }, { emoji: "🥣", keywords: ["миска с ложкой"] }, { emoji: "🥗", keywords: ["салат"] }, { emoji: "🍿", keywords: ["попкорн"] }, { emoji: "🧈", keywords: ["сливочное масло"] }, { emoji: "🧂", keywords: ["соль"] }, { emoji: "🥫", keywords: ["консервы"] }, { emoji: "🍱", keywords: ["бенто"] }, { emoji: "🍘", keywords: ["рисовый крекер"] }, { emoji: "🍙", keywords: ["рисовый шарик"] }, { emoji: "🍚", keywords: ["рис"] }, { emoji: "🍛", keywords: ["карри"] }, { emoji: "🍜", keywords: ["лапша"] }, { emoji: "🍝", keywords: ["спагетти"] }, { emoji: "🍠", keywords: ["батат"] }, { emoji: "🍢", keywords: ["одэн"] }, { emoji: "🍣", keywords: ["суши"] }, { emoji: "🍤", keywords: ["креветка в кляре"] }, { emoji: "🍥", keywords: ["нарутомаки"] }, { emoji: "🥮", keywords: ["лунный пряник"] }, { emoji: "🍡", keywords: ["данго"] }, { emoji: "🥟", keywords: ["пельмень"] }, { emoji: "🥠", keywords: ["печенье с предсказанием"] }, { emoji: "🥡", keywords: ["еда на вынос"] }, { emoji: "🦀", keywords: ["краб"] }, { emoji: "🦞", keywords: ["лобстер"] }, { emoji: "🦐", keywords: ["креветка"] }, { emoji: "🦑", keywords: ["кальмар"] }, { emoji: "🦪", keywords: ["устрица"] }, { emoji: "🍦", keywords: ["мороженое"] }, { emoji: "🍧", keywords: ["десерт из льда"] }, { emoji: "🍨", keywords: ["мороженое в креманке"] }, { emoji: "🍩", keywords: ["пончик"] }, { emoji: "🍪", keywords: ["печенье"] }, { emoji: "🎂", keywords: ["торт"] }, { emoji: "🍰", keywords: ["кусок торта"] }, { emoji: "🧁", keywords: ["кекс"] }, { emoji: "🥧", keywords: ["пирог"] }, { emoji: "🍫", keywords: ["шоколад"] }, { emoji: "🍬", keywords: ["конфета"] }, { emoji: "🍭", keywords: ["леденец"] }, { emoji: "🍮", keywords: ["пудинг"] }, { emoji: "🍯", keywords: ["мед"] }, { emoji: "🍼", keywords: ["бутылочка"] }, { emoji: "🥛", keywords: ["молоко"] }, { emoji: "☕", keywords: ["кофе"] }, { emoji: "🍵", keywords: ["чай"] }, { emoji: "🍶", keywords: ["саке"] }, { emoji: "🍾", keywords: ["шампанское"] }, { emoji: "🍷", keywords: ["вино"] }, { emoji: "🍸", keywords: ["коктейль"] }, { emoji: "🍹", keywords: ["тропический напиток"] }, { emoji: "🍺", keywords: ["пиво"] }, { emoji: "🍻", keywords: ["чокающиеся кружки пива"] }, { emoji: "🥂", keywords: ["чокающиеся бокалы"] }, { emoji: "🥃", keywords: ["виски"] }, { emoji: "🥤", keywords: ["напиток с собой"] }, { emoji: "🧃", keywords: ["сок в коробке"] }, { emoji: "🧉", keywords: ["мате"] }, { emoji: "🧊", keywords: ["кубик льда"] }, { emoji: "🥢", keywords: ["палочки для еды"] }, { emoji: "🍽️", keywords: ["тарелка с вилкой и ножом"] }, { emoji: "🍴", keywords: ["вилка и нож"] }, { emoji: "🥄", keywords: ["ложка"] }
        ]
    },
    {
        name: "Действия",
        id: "activities",
        emojis: [
            { emoji: "🕴️", keywords: ["левитирующий человек"] }, { emoji: "🧗", keywords: ["скалолаз"] }, { emoji: "🤺", keywords: ["фехтование"] }, { emoji: "🏇", keywords: ["скачки"] }, { emoji: "⛷️", keywords: ["лыжник"] }, { emoji: "🏂", keywords: ["сноубордист"] }, { emoji: "🏌️", keywords: ["гольфист"] }, { emoji: "🏄", keywords: ["серфер"] }, { emoji: "🚣", keywords: ["гребец"] }, { emoji: "🏊", keywords: ["пловец"] }, { emoji: "⛹️", keywords: ["баскетболист"] }, { emoji: "🏋️", keywords: ["штангист"] }, { emoji: "🚴", keywords: ["велосипедист"] }, { emoji: "🚵", keywords: ["горный велосипедист"] }, { emoji: "🤸", keywords: ["колесо"] }, { emoji: "🤼", keywords: ["борцы"] }, { emoji: "🤽", keywords: ["водное поло"] }, { emoji: "🤾", keywords: ["гандбол"] }, { emoji: "🤹", keywords: ["жонглер"] }, { emoji: "🧘", keywords: ["йога"] }, { emoji: "🎪", keywords: ["цирк"] }, { emoji: "🛹", keywords: ["скейтборд"] }, { emoji: "🛶", keywords: ["каноэ"] }, { emoji: "🎗️", keywords: ["лента"] }, { emoji: "🎟️", keywords: ["билет"] }, { emoji: "🎫", keywords: ["билет"] }, { emoji: "🏆", keywords: ["кубок"] }, { emoji: "🏅", keywords: ["медаль"] }, { emoji: "🥇", keywords: ["золотая медаль"] }, { emoji: "🥈", keywords: ["серебряная медаль"] }, { emoji: "🥉", keywords: ["бронзовая медаль"] }, { emoji: "⚽", keywords: ["футбол"] }, { emoji: "⚾", keywords: ["бейсбол"] }, { emoji: "🥎", keywords: ["софтбол"] }, { emoji: "🏀", keywords: ["баскетбол"] }, { emoji: "🏐", keywords: ["волейбол"] }, { emoji: "🏈", keywords: ["американский футбол"] }, { emoji: "🏉", keywords: ["регби"] }, { emoji: "🎾", keywords: ["теннис"] }, { emoji: "🥏", keywords: ["фрисби"] }, { emoji: "🎳", keywords: ["боулинг"] }, { emoji: "🏏", keywords: ["крикет"] }, { emoji: "🏑", keywords: ["хоккей на траве"] }, { emoji: "🏒", keywords: ["хоккей"] }, { emoji: "🥍", keywords: ["лакросс"] }, { emoji: "🏓", keywords: ["пинг-понг"] }, { emoji: "🏸", keywords: ["бадминтон"] }, { emoji: "🥊", keywords: ["боксерская перчатка"] }, { emoji: "🥋", keywords: ["кимоно"] }, { emoji: "🥅", keywords: ["ворота"] }, { emoji: "⛳", keywords: ["лунка"] }, { emoji: "⛸️", keywords: ["конек"] }, { emoji: "🎣", keywords: ["рыбалка"] }, { emoji: "🤿", keywords: ["маска для дайвинга"] }, { emoji: "🎽", keywords: ["майка"] }, { emoji: "🎿", keywords: ["лыжи"] }, { emoji: "🛷", keywords: ["сани"] }, { emoji: "🥌", keywords: ["керлинг"] }, { emoji: "🎯", keywords: ["мишень"] }, { emoji: "🪀", keywords: ["йо-йо"] }, { emoji: "🪁", keywords: ["воздушный змей"] }, { emoji: "🎱", keywords: ["бильярд"] }, { emoji: "🔮", keywords: ["хрустальный шар"] }, { emoji: "🧿", keywords: ["назар"] }, { emoji: "🎮", keywords: ["видеоигра"] }, { emoji: "🕹️", keywords: ["джойстик"] }, { emoji: "🎰", keywords: ["игровой автомат"] }, { emoji: "🎲", keywords: ["игральная кость"] }, { emoji: "🧩", keywords: ["пазл"] }, { emoji: "🧸", keywords: ["мишка"] }, { emoji: "♟️", keywords: ["пешка"] }, { emoji: "🎭", keywords: ["маски"] }, { emoji: "🎨", keywords: ["палитра"] }, { emoji: "🧵", keywords: ["нитки"] }, { emoji: "🧶", keywords: ["клубок"] }, { emoji: "🎼", keywords: ["ноты"] }, { emoji: "🎤", keywords: ["микрофон"] }, { emoji: "🎧", keywords: ["наушники"] }, { emoji: "🎷", keywords: ["саксофон"] }, { emoji: "🎸", keywords: ["гитара"] }, { emoji: "🎹", keywords: ["клавиши"] }, { emoji: "🎺", keywords: ["труба"] }, { emoji: "🎻", keywords: ["скрипка"] }, { emoji: "🪕", keywords: ["банджо"] }, { emoji: "🥁", keywords: ["барабан"] }, { emoji: "🎬", keywords: ["хлопушка"] }, { emoji: "🏹", keywords: ["лук и стрела"] }
        ]
    },
    {
        name: "Путешествия и места",
        id: "travel_places",
        emojis: [
            { emoji: "🚗", keywords: ["автомобиль"] }, { emoji: "🚕", keywords: ["такси"] }, { emoji: "🚙", keywords: ["внедорожник"] }, { emoji: "🚌", keywords: ["автобус"] }, { emoji: "🚎", keywords: ["троллейбус"] }, { emoji: "🏎️", keywords: ["гоночная машина"] }, { emoji: "🚓", keywords: ["полицейская машина"] }, { emoji: "🚑", keywords: ["скорая помощь"] }, { emoji: "🚒", keywords: ["пожарная машина"] }, { emoji: "🚐", keywords: ["микроавтобус"] }, { emoji: "🚚", keywords: ["грузовик"] }, { emoji: "🚛", keywords: ["автопоезд"] }, { emoji: "🚜", keywords: ["трактор"] }, { emoji: "🛴", keywords: ["самокат"] }, { emoji: "🚲", keywords: ["велосипед"] }, { emoji: "🛵", keywords: ["мопед"] }, { emoji: "🏍️", keywords: ["мотоцикл"] }, { emoji: "🛺", keywords: ["авторикша"] }, { emoji: "🚨", keywords: ["мигалка"] }, { emoji: "🚔", keywords: ["полицейская машина навстречу"] }, { emoji: "🚍", keywords: ["автобус навстречу"] }, { emoji: "🚘", keywords: ["автомобиль навстречу"] }, { emoji: "🚖", keywords: ["такси навстречу"] }, { emoji: "🚡", keywords: ["канатная дорога"] }, { emoji: "🚠", keywords: ["горная канатная дорога"] }, { emoji: "🚟", keywords: ["подвесная железная дорога"] }, { emoji: "🚃", keywords: ["железнодорожный вагон"] }, { emoji: "🚋", keywords: ["трамвай"] }, { emoji: "🚞", keywords: ["горная железная дорога"] }, { emoji: "🚝", keywords: ["монорельс"] }, { emoji: "🚄", keywords: ["скоростной поезд"] }, { emoji: "🚅", keywords: ["поезд-пуля"] }, { emoji: "🚈", keywords: ["легкорельсовый транспорт"] }, { emoji: "🚂", keywords: ["паровоз"] }, { emoji: "🚆", keywords: ["поезд"] }, { emoji: "🚇", keywords: ["метро"] }, { emoji: "🚊", keywords: ["трамвай"] }, { emoji: "🚉", keywords: ["станция"] }, { emoji: "✈️", keywords: ["самолет"] }, { emoji: "🛫", keywords: ["взлет"] }, { emoji: "🛬", keywords: ["посадка"] }, { emoji: "🛩️", keywords: ["небольшой самолет"] }, { emoji: "💺", keywords: ["сиденье"] }, { emoji: "🛰️", keywords: ["спутник"] }, { emoji: "🚀", keywords: ["ракета"] }, { emoji: "🛸", keywords: ["летающая тарелка"] }, { emoji: "🚁", keywords: ["вертолет"] }, { emoji: "🛶", keywords: ["каноэ"] }, { emoji: "⛵", keywords: ["парусник"] }, { emoji: "🚤", keywords: ["катер"] }, { emoji: "🛥️", keywords: ["моторная лодка"] }, { emoji: "🛳️", keywords: ["пассажирский лайнер"] }, { emoji: "⛴️", keywords: ["паром"] }, { emoji: "🚢", keywords: ["корабль"] }, { emoji: "⚓", keywords: ["якорь"] }, { emoji: "⛽", keywords: ["заправка"] }, { emoji: "🚧", keywords: ["дорожные работы"] }, { emoji: "🚦", keywords: ["светофор"] }, { emoji: "🚥", keywords: ["горизонтальный светофор"] }, { emoji: "🛑", keywords: ["знак стоп"] }, { emoji: "🗽", keywords: ["статуя свободы"] }, { emoji: "🗼", keywords: ["токийская башня"] }, { emoji: "🏰", keywords: ["замок"] }, { emoji: "🏯", keywords: ["японский замок"] }, { emoji: "🏟️", keywords: ["стадион"] }, { emoji: "🎡", keywords: ["колесо обозрения"] }, { emoji: "🎢", keywords: ["американские горки"] }, { emoji: "🎠", keywords: ["карусель"] }, { emoji: "⛲", keywords: ["фонтан"] }, { emoji: "⛱️", keywords: ["зонт на пляже"] }, { emoji: "🏖️", keywords: ["пляж с зонтом"] }, { emoji: "🏝️", keywords: ["остров"] }, { emoji: "🏜️", keywords: ["пустыня"] }, { emoji: "🌋", keywords: ["вулкан"] }, { emoji: "⛰️", keywords: ["гора"] }, { emoji: "🏔️", keywords: ["снежная гора"] }, { emoji: "🗻", keywords: ["фудзияма"] }, { emoji: "🏕️", keywords: ["кемпинг"] }, { emoji: "⛺", keywords: ["палатка"] }, { emoji: "🏠", keywords: ["дом"] }, { emoji: "🏡", keywords: ["дом с садом"] }, { emoji: "🏘️", keywords: ["жилой район"] }, { emoji: "🏚️", keywords: ["заброшенный дом"] }, { emoji: "🏗️", keywords: ["стройка"] }, { emoji: "🏭", keywords: ["завод"] }, { emoji: "🏢", keywords: ["офисное здание"] }, { emoji: "🏬", keywords: ["универмаг"] }, { emoji: "🏣", keywords: ["почта"] }, { emoji: "🏤", keywords: ["европейская почта"] }, { emoji: "🏥", keywords: ["больница"] }, { emoji: "🏦", keywords: ["банк"] }, { emoji: "🏨", keywords: ["отель"] }, { emoji: "🏪", keywords: ["круглосуточный магазин"] }, { emoji: "🏫", keywords: ["школа"] }, { emoji: "🏩", keywords: ["отель для свиданий"] }, { emoji: "💒", keywords: ["свадьба"] }, { emoji: "🏛️", keywords: ["классическое здание"] }, { emoji: "⛪", keywords: ["церковь"] }, { emoji: "🕌", keywords: ["мечеть"] }, { emoji: "🕍", keywords: ["синагога"] }, { emoji: "🛕", keywords: ["индуистский храм"] }, { emoji: "🕋", keywords: ["кааба"] }, { emoji: "⛩️", keywords: ["тории"] }
        ]
    },
    {
        name: "Объекты",
        id: "objects",
        emojis: [
            { emoji: "❤️‍🔥", keywords: ["сердце в огне"] }, { emoji: "❤️‍🩹", keywords: ["залеченное сердце"] }, { emoji: "💌", keywords: ["любовное письмо"] }, { emoji: "💘", keywords: ["сердце со стрелой"] }, { emoji: "💝", keywords: ["сердце с лентой"] }, { emoji: "💖", keywords: ["сверкающее сердце"] }, { emoji: "💗", keywords: ["растущее сердце"] }, { emoji: "💓", keywords: ["бьющееся сердце"] }, { emoji: "💞", keywords: ["вращающиеся сердца"] }, { emoji: "💕", keywords: ["два сердца"] }, { emoji: "💟", keywords: ["украшение в виде сердца"] }, { emoji: "❣️", keywords: ["восклицательный знак в виде сердца"] }, { emoji: "💔", keywords: ["разбитое сердце"] }, { emoji: "🧡", keywords: ["оранжевое сердце"] }, { emoji: "💛", keywords: ["желтое сердце"] }, { emoji: "💚", keywords: ["зеленое сердце"] }, { emoji: "💙", keywords: ["синее сердце"] }, { emoji: "💜", keywords: ["фиолетовое сердце"] }, { emoji: "🤎", keywords: ["коричневое сердце"] }, { emoji: "🖤", keywords: ["черное сердце"] }, { emoji: "🤍", keywords: ["белое сердце"] }, { emoji: "💋", keywords: ["отпечаток губ"] }, { emoji: "💯", keywords: ["сто баллов"] }, { emoji: "💢", keywords: ["символ гнева"] }, { emoji: "💣", keywords: ["бомба"] }, { emoji: "💤", keywords: ["сон"] }, { emoji: "👋", keywords: ["машет рукой"] }, { emoji: "🤚", keywords: ["поднятая рука"] }, { emoji: "🖐️", keywords: ["раскрытая ладонь"] }, { emoji: "✋", keywords: ["поднятая рука"] }, { emoji: "🖖", keywords: ["вулканский салют"] }, { emoji: "👌", keywords: ["окей"] }, { emoji: "🤌", keywords: ["щепотка"] }, { emoji: "🤏", keywords: ["маленькое расстояние"] }, { emoji: "✌️", keywords: ["знак победы"] }, { emoji: "🤞", keywords: ["скрещенные пальцы"] }, { emoji: "🤟", keywords: ["жест любви"] }, { emoji: "🤘", keywords: ["коза"] }, { emoji: "🤙", keywords: ["позвони мне"] }, { emoji: "👈", keywords: ["указательный палец влево"] }, { emoji: "👉", keywords: ["указательный палец вправо"] }, { emoji: "👆", keywords: ["указательный палец вверх"] }, { emoji: "🖕", keywords: ["средний палец"] }, { emoji: "👇", keywords: ["указательный палец вниз"] }, { emoji: "☝️", keywords: ["указательный палец вверх"] }, { emoji: "👍", keywords: ["палец вверх"] }, { emoji: "👎", keywords: ["палец вниз"] }, { emoji: "✊", keywords: ["кулак"] }, { emoji: "👊", keywords: ["удар кулаком"] }, { emoji: "🤛", keywords: ["кулак влево"] }, { emoji: "🤜", keywords: ["кулак вправо"] }, { emoji: "👏", keywords: ["аплодисменты"] }, { emoji: "🙌", keywords: ["поднятые руки"] }, { emoji: "👐", keywords: ["раскрытые ладони"] }, { emoji: "🤲", keywords: ["сложенные ладони"] }, { emoji: "🤝", keywords: ["рукопожатие"] }, { emoji: "🙏", keywords: ["сложенные руки"] }, { emoji: "✍️", keywords: ["пишущая рука"] }, { emoji: "💅", keywords: ["маникюр"] }, { emoji: "🤳", keywords: ["селфи"] }, { emoji: "💪", keywords: ["бицепс"] }, { emoji: "🦾", keywords: ["механическая рука"] }, { emoji: "🦿", keywords: ["механическая нога"] }, { emoji: "🦵", keywords: ["нога"] }, { emoji: "🦶", keywords: ["стопа"] }, { emoji: "👂", keywords: ["ухо"] }, { emoji: "🦻", keywords: ["ухо со слуховым аппаратом"] }, { emoji: "👃", keywords: ["нос"] }, { emoji: "🧠", keywords: ["мозг"] }, { emoji: "🫀", keywords: ["сердце"] }, { emoji: "🫁", keywords: ["легкие"] }, { emoji: "🦷", keywords: ["зуб"] }, { emoji: "🦴", keywords: ["кость"] }, { emoji: "👀", keywords: ["глаза"] }, { emoji: "👁️", keywords: ["глаз"] }, { emoji: "👅", keywords: ["язык"] }, { emoji: "👄", keywords: ["рот"] }
        ]
    },
    {
        name: "Символы",
        id: "symbols",
        emojis: [
            { emoji: "☮️", keywords: ["пацифик"] }, { emoji: "✝️", keywords: ["латинский крест"] }, { emoji: "☪️", keywords: ["звезда и полумесяц"] }, { emoji: "🕉️", keywords: ["ом"] }, { emoji: "☸️", keywords: ["колесо дхармы"] }, { emoji: "✡️", keywords: ["звезда давида"] }, { emoji: "🔯", keywords: ["шестиконечная звезда"] }, { emoji: "🕎", keywords: ["менора"] }, { emoji: "☯️", keywords: ["инь-ян"] }, { emoji: "☦️", keywords: ["православный крест"] }, { emoji: "🛐", keywords: ["место поклонения"] }, { emoji: "⛎", keywords: ["змееносец"] }, { emoji: "♈", keywords: ["овен"] }, { emoji: "♉", keywords: ["телец"] }, { emoji: "♊", keywords: ["близнецы"] }, { emoji: "♋", keywords: ["рак"] }, { emoji: "♌", keywords: ["лев"] }, { emoji: "♍", keywords: ["дева"] }, { emoji: "♎", keywords: ["весы"] }, { emoji: "♏", keywords: ["скорпион"] }, { emoji: "♐", keywords: ["стрелец"] }, { emoji: "♑", keywords: ["козерог"] }, { emoji: "♒", keywords: ["водолей"] }, { emoji: "♓", keywords: ["рыбы"] }, { emoji: "🆔", keywords: ["id"] }, { emoji: "⚛️", keywords: ["атом"] }, { emoji: "🉑", keywords: ["японская кнопка приемлемо"] }, { emoji: "☢️", keywords: ["радиация"] }, { emoji: "☣️", keywords: ["биологическая опасность"] }, { emoji: "📴", keywords: ["мобильный телефон выключен"] }, { emoji: "📳", keywords: ["вибрация"] }, { emoji: "🈶", keywords: ["японская кнопка не бесплатно"] }, { emoji: "🈚", keywords: ["японская кнопка бесплатно"] }, { emoji: "🈸", keywords: ["японская кнопка приложение"] }, { emoji: "🈺", keywords: ["японская кнопка открыто"] }, { emoji: "🈷️", keywords: ["японская кнопка ежемесячно"] }, { emoji: "✴️", keywords: ["восьмиконечная звезда"] }, { emoji: "🆚", keywords: ["против"] }, { emoji: "💮", keywords: ["белый цветок"] }, { emoji: "🉐", keywords: ["японская кнопка сделка"] }, { emoji: "㊙️", keywords: ["японская кнопка секрет"] }, { emoji: "㊗️", keywords: ["японская кнопка поздравление"] }, { emoji: "🈴", keywords: ["японская кнопка проходной балл"] }, { emoji: "🈵", keywords: ["японская кнопка нет свободных мест"] }, { emoji: "🈹", keywords: ["японская кнопка скидка"] }, { emoji: "🈲", keywords: ["японская кнопка запрещено"] }, { emoji: "🅰️", keywords: ["группа крови a"] }, { emoji: "🅱️", keywords: ["группа крови b"] }, { emoji: "🆎", keywords: ["группа крови ab"] }, { emoji: "🆑", keywords: ["cl"] }, { emoji: "🅾️", keywords: ["группа крови o"] }, { emoji: "🆘", keywords: ["sos"] }, { emoji: "❌", keywords: ["крест"] }, { emoji: "⭕", keywords: ["пустой круг"] }, { emoji: "🛑", keywords: ["стоп"] }, { emoji: "⛔", keywords: ["въезд запрещен"] }, { emoji: "📛", keywords: ["бейдж"] }, { emoji: "🚫", keywords: ["запрещено"] }, { emoji: "💯", keywords: ["сто баллов"] }, { emoji: "💢", keywords: ["гнев"] }, { emoji: "♨️", keywords: ["горячие источники"] }, { emoji: "🚷", keywords: ["пешеходам вход воспрещен"] }, { emoji: "🚯", keywords: ["не сорить"] }, { emoji: "🚳", keywords: ["велосипеды запрещены"] }, { emoji: "🚱", keywords: ["непитьевая вода"] }, { emoji: "🔞", keywords: ["18+"] }, { emoji: "📵", keywords: ["телефоны запрещены"] }, { emoji: "🚭", keywords: ["не курить"] }, { emoji: "❗", keywords: ["восклицательный знак"] }, { emoji: "❕", keywords: ["белый восклицательный знак"] }, { emoji: "❓", keywords: ["вопросительный знак"] }, { emoji: "❔", keywords: ["белый вопросительный знак"] }, { emoji: "‼️", keywords: ["двойной восклицательный знак"] }, { emoji: "⁉️", keywords: ["восклицательный и вопросительный знаки"] }, { emoji: "🔅", keywords: ["тусклый"] }, { emoji: "🔆", keywords: ["яркий"] }, { emoji: "〽️", keywords: ["знак чередования"] }, { emoji: "⚠️", keywords: ["предупреждение"] }, { emoji: "🚸", keywords: ["осторожно, дети"] }, { emoji: "🔱", keywords: ["трезубец"] }, { emoji: "⚜️", keywords: ["флер-де-лис"] }, { emoji: "🔰", keywords: ["знак новичка"] }, { emoji: "♻️", keywords: ["переработка"] }, { emoji: "✅", keywords: ["галочка"] }, { emoji: "🈯", keywords: ["японская кнопка зарезервировано"] }, { emoji: "💹", keywords: ["график роста"] }, { emoji: "❇️", keywords: ["блеск"] }, { emoji: "✳️", keywords: ["восьмилучевая звездочка"] }, { emoji: "❎", keywords: ["крест в квадрате"] }, { emoji: "🌐", keywords: ["глобус с меридианами"] }, { emoji: "💠", keywords: ["алмаз с точкой"] }, { emoji: "Ⓜ️", keywords: ["м в круге"] }, { emoji: "🌀", keywords: ["циклон"] }, { emoji: "💤", keywords: ["сон"] }, { emoji: "🏧", keywords: ["банкомат"] }, { emoji: "🚾", keywords: ["туалет"] }, { emoji: "♿", keywords: ["инвалид"] }, { emoji: "🅿️", keywords: ["парковка"] }, { emoji: "🈳", keywords: ["японская кнопка свободно"] }, { emoji: "🈂️", keywords: ["японская кнопка плата за обслуживание"] }, { emoji: "🛂", keywords: ["паспортный контроль"] }, { emoji: "🛃", keywords: ["таможня"] }, { emoji: "🛄", keywords: ["выдача багажа"] }, { emoji: "🛅", keywords: ["камера хранения"] }
        ]
    },
    {
        name: "Флаги",
        id: "flags",
        emojis: [
            { emoji: "🏁", keywords: ["финишный флаг"] }, { emoji: "🚩", keywords: ["треугольный флаг"] }, { emoji: "🎌", keywords: ["скрещенные флаги"] }, { emoji: "🏴", keywords: ["черный флаг"] }, { emoji: "🏳️", keywords: ["белый флаг"] }, { emoji: "🏳️‍🌈", keywords: ["радужный флаг"] }, { emoji: "🏳️‍⚧️", keywords: ["флаг трансгендеров"] }, { emoji: "🏴‍☠️", keywords: ["пиратский флаг"] }, { emoji: "🇦🇨", keywords: ["флаг острова вознесения"] }, { emoji: "🇦🇩", keywords: ["флаг андорры"] }, { emoji: "🇦🇪", keywords: ["флаг оаэ"] }, { emoji: "🇦🇫", keywords: ["флаг афганистана"] }, { emoji: "🇦🇬", keywords: ["флаг антигуа и барбуды"] }, { emoji: "🇦🇮", keywords: ["флаг ангильи"] }, { emoji: "🇦🇱", keywords: ["флаг албании"] }, { emoji: "🇦🇲", keywords: ["флаг армении"] }, { emoji: "🇦🇴", keywords: ["флаг анголы"] }, { emoji: "🇦🇶", keywords: ["флаг антарктиды"] }, { emoji: "🇦🇷", keywords: ["флаг аргентины"] }, { emoji: "🇦🇸", keywords: ["флаг американского самоа"] }, { emoji: "🇦🇹", keywords: ["флаг австрии"] }, { emoji: "🇦🇺", keywords: ["флаг австралии"] }, { emoji: "🇦🇼", keywords: ["флаг арубы"] }, { emoji: "🇦🇽", keywords: ["флаг аландских островов"] }, { emoji: "🇦🇿", keywords: ["флаг азербайджана"] }, { emoji: "🇧🇦", keywords: ["флаг боснии и герцеговины"] }, { emoji: "🇧🇧", keywords: ["флаг барбадоса"] }, { emoji: "🇧🇩", keywords: ["флаг бангладеш"] }, { emoji: "🇧🇪", keywords: ["флаг бельгии"] }, { emoji: "🇧🇫", keywords: ["флаг буркина-фасо"] }, { emoji: "🇧🇬", keywords: ["флаг болгарии"] }, { emoji: "🇧🇭", keywords: ["флаг бахрейна"] }, { emoji: "🇧🇮", keywords: ["флаг бурунди"] }, { emoji: "🇧🇯", keywords: ["флаг бенина"] }, { emoji: "🇧🇱", keywords: ["флаг сен-бартелеми"] }, { emoji: "🇧🇲", keywords: ["флаг бермуд"] }, { emoji: "🇧🇳", keywords: ["флаг брунея"] }, { emoji: "🇧🇴", keywords: ["флаг боливии"] }, { emoji: "🇧🇶", keywords: ["флаг карибских нидерландов"] }, { emoji: "🇧🇷", keywords: ["флаг бразилии"] }, { emoji: "🇧🇸", keywords: ["флаг багам"] }, { emoji: "🇧🇹", keywords: ["флаг бутана"] }, { emoji: "🇧🇻", keywords: ["флаг острова буве"] }, { emoji: "🇧🇼", keywords: ["флаг ботсваны"] }, { emoji: "🇧🇾", keywords: ["флаг беларуси"] }, { emoji: "🇧🇿", keywords: ["флаг белиза"] }, { emoji: "🇨🇦", keywords: ["флаг канады"] }, { emoji: "🇨🇨", keywords: ["флаг кокосовых островов"] }, { emoji: "🇨🇩", keywords: ["флаг конго - киншаса"] }, { emoji: "🇨🇫", keywords: ["флаг центральноафриканской республики"] }, { emoji: "🇨🇬", keywords: ["флаг конго - браззавиль"] }, { emoji: "🇨🇭", keywords: ["флаг швейцарии"] }, { emoji: "🇨🇮", keywords: ["флаг кот-д’ивуара"] }, { emoji: "🇨🇰", keywords: ["флаг островов кука"] }, { emoji: "🇨🇱", keywords: ["флаг чили"] }, { emoji: "🇨🇲", keywords: ["флаг камеруна"] }, { emoji: "🇨🇳", keywords: ["флаг китая"] }, { emoji: "🇨🇴", keywords: ["флаг колумбии"] }, { emoji: "🇨🇵", keywords: ["флаг острова клиппертон"] }, { emoji: "🇨🇷", keywords: ["флаг коста-рики"] }, { emoji: "🇨🇺", keywords: ["флаг кубы"] }, { emoji: "🇨🇻", keywords: ["флаг кабо-верде"] }, { emoji: "🇨🇼", keywords: ["флаг кюрасао"] }, { emoji: "🇨🇽", keywords: ["флаг острова рождества"] }, { emoji: "🇨🇾", keywords: ["флаг кипра"] }, { emoji: "🇨🇿", keywords: ["флаг чехии"] }, { emoji: "🇩🇪", keywords: ["флаг германии"] }, { emoji: "🇩🇬", keywords: ["флаг диего-гарсии"] }, { emoji: "🇩🇯", keywords: ["флаг джибути"] }, { emoji: "🇩🇰", keywords: ["флаг дании"] }, { emoji: "🇩🇲", keywords: ["флаг доминики"] }, { emoji: "🇩🇴", keywords: ["флаг доминиканской республики"] }, { emoji: "🇩🇿", keywords: ["флаг алжира"] }, { emoji: "🇪🇦", keywords: ["флаг сеуты и мелильи"] }, { emoji: "🇪🇨", keywords: ["флаг эквадора"] }, { emoji: "🇪🇪", keywords: ["флаг эстонии"] }, { emoji: "🇪🇬", keywords: ["флаг египта"] }, { emoji: "🇪🇭", keywords: ["флаг западной сахары"] }, { emoji: "🇪🇷", keywords: ["флаг эритреи"] }, { emoji: "🇪🇸", keywords: ["флаг испании"] }, { emoji: "🇪🇹", keywords: ["флаг эфиопии"] }, { emoji: "🇪🇺", keywords: ["флаг европейского союза"] }, { emoji: "🇫🇮", keywords: ["флаг финляндии"] }, { emoji: "🇫🇯", keywords: ["флаг фиджи"] }, { emoji: "🇫🇰", keywords: ["флаг фолклендских островов"] }, { emoji: "🇫🇲", keywords: ["флаг микронезии"] }, { emoji: "🇫🇴", keywords: ["флаг фарерских островов"] }, { emoji: "🇫🇷", keywords: ["флаг франции"] }
        ]
    }
];

const MAX_RECENT_EMOJIS = 12;

function ensureMenuDOM() {
    if (menuElement && document.body.contains(menuElement)) return;
    if (menuElement) menuElement.remove();
    menuElement = document.createElement('div');
    menuElement.id = 'reaction-emoji-menu';
    menuElement.className = 'reaction-menu';
    
    const searchContainer = document.createElement('div');
    searchContainer.className = 'reaction-menu-search-container';
    
    searchInputElement = document.createElement('input');
    searchInputElement.type = 'text';
    searchInputElement.placeholder = 'Найти эмодзи...';
    searchInputElement.className = 'reaction-menu-search-input';
    
    removeIconButton = document.createElement('button');
    removeIconButton.className = 'reaction-menu-remove-button';
    removeIconButton.innerHTML = `<div class="reaction-menu-remove-icon"></div>`;
    removeIconButton.style.display = 'none';

    searchContainer.appendChild(searchInputElement);
    searchContainer.appendChild(removeIconButton);
    
    scrollAreaElement = document.createElement('div');
    scrollAreaElement.className = 'reaction-menu-scroll-area';

    menuElement.appendChild(searchContainer);
    menuElement.appendChild(scrollAreaElement);
    
    document.body.appendChild(menuElement);
    
    searchInputElement.addEventListener('input', handleSearchInput);
    searchInputElement.addEventListener('keydown', (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            searchInputElement.select();
        }
    });

    menuElement.addEventListener('mousedown', (e) => e.stopPropagation());
    scrollAreaElement.addEventListener('click', handleEmojiClick);
    removeIconButton.addEventListener('click', handleRemoveIconClick);
}

function updateEmojiHighlight() {
    if (!scrollAreaElement) return;
    const allEmojiItems = scrollAreaElement.querySelectorAll('.reaction-emoji-item');
    allEmojiItems.forEach((item, index) => {
        item.classList.toggle('selected', index === currentEmojiIndex);
        if (index === currentEmojiIndex) {
            item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    });
}

function selectCurrentEmoji() {
    if (currentEmojiIndex < 0) return;
    const allEmojiItems = scrollAreaElement.querySelectorAll('.reaction-emoji-item');
    if (currentEmojiIndex < allEmojiItems.length) {
        allEmojiItems[currentEmojiIndex].click();
    }
}

function navigateGrid(direction) {
    if (!scrollAreaElement) return;
    const allEmojiItems = scrollAreaElement.querySelectorAll('.reaction-emoji-item');
    if (allEmojiItems.length === 0) return;

    const grid = scrollAreaElement.querySelector('.reaction-emoji-grid');
    if (!grid) return;
    
    const firstItem = grid.querySelector('.reaction-emoji-item');
    if (!firstItem) return;

    const gridWidth = grid.clientWidth;
    const itemWidth = firstItem.offsetWidth;
    const gap = parseInt(window.getComputedStyle(grid).gap, 10) || 0;
    const numColumns = Math.floor(gridWidth / (itemWidth + gap));

    let newIndex = currentEmojiIndex;

    switch(direction) {
        case 'ArrowUp':
            newIndex -= numColumns;
            break;
        case 'ArrowDown':
            newIndex += numColumns;
            break;
        case 'ArrowLeft':
            newIndex -= 1;
            break;
        case 'ArrowRight':
            newIndex += 1;
            break;
    }

    if (newIndex >= 0 && newIndex < allEmojiItems.length) {
        currentEmojiIndex = newIndex;
        updateEmojiHighlight();
    }
}

function populateEmojis(searchTerm = "") {
    if (!scrollAreaElement) return;
    scrollAreaElement.innerHTML = '';
    const lowerSearchTerm = searchTerm.toLowerCase().trim();
    let foundResultsOverall = false;
    emojiData.forEach(category => {
        let emojisToDisplay;
        if (category.id === "recent") {
            emojisToDisplay = lowerSearchTerm ?
                category.emojis.filter(eObj =>
                    eObj.emoji.includes(lowerSearchTerm) ||
                    (eObj.keywords && eObj.keywords.some(kw => kw.toLowerCase().includes(lowerSearchTerm)))
                ) :
                category.emojis;
        } else {
            emojisToDisplay = category.emojis.filter(eObj =>
                eObj.emoji.includes(lowerSearchTerm) ||
                (eObj.keywords && eObj.keywords.some(kw => kw.toLowerCase().includes(lowerSearchTerm))) ||
                (searchTerm && category.name.toLowerCase().includes(lowerSearchTerm))
            );
        }
        if (emojisToDisplay.length > 0) {
            foundResultsOverall = true;
            const categoryDiv = document.createElement('div');
            categoryDiv.className = 'reaction-menu-category';
            const titleDiv = document.createElement('div');
            titleDiv.className = 'reaction-menu-category-title';
            titleDiv.textContent = category.name;
            categoryDiv.appendChild(titleDiv);
            const gridDiv = document.createElement('div');
            gridDiv.className = 'reaction-emoji-grid';
            emojisToDisplay.forEach(emojiObj => {
                const emojiButton = document.createElement('button');
                emojiButton.className = 'reaction-emoji-item';
                emojiButton.textContent = emojiObj.emoji;
                emojiButton.dataset.emoji = emojiObj.emoji;
                gridDiv.appendChild(emojiButton);
            });
            categoryDiv.appendChild(gridDiv);
            scrollAreaElement.appendChild(categoryDiv);
        }
    });
    if (!foundResultsOverall && lowerSearchTerm) {
        const noResultsDiv = document.createElement('div');
        noResultsDiv.className = 'reaction-menu-no-results';
        noResultsDiv.textContent = 'Эмодзи не найдены';
        scrollAreaElement.appendChild(noResultsDiv);
    }
    currentEmojiIndex = -1;
    if (foundResultsOverall) {
        currentEmojiIndex = 0;
        updateEmojiHighlight();
    }
}

function positionMenu() {
    if (!isVisible || !menuElement || !positionAnchorElement) return;
    const anchorRect = positionAnchorElement.getBoundingClientRect();
    menuElement.style.display = 'flex';
    const menuRect = menuElement.getBoundingClientRect();
    let top = anchorRect.top + window.scrollY;
    let left = anchorRect.right + window.scrollX + 8;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    if (left + menuRect.width > viewportWidth - 10) {
        left = anchorRect.left + window.scrollX - menuRect.width - 8;
    }
    if (top + menuRect.height > viewportHeight + window.scrollY - 10) {
        top = viewportHeight + window.scrollY - menuRect.height - 10;
    }
    if (left < 10) left = 10;
    if (top < window.scrollY + 10) top = window.scrollY + 10;
    menuElement.style.top = `${top}px`;
    menuElement.style.left = `${left}px`;
}

function handleSearchInput() {
    if (!searchInputElement) return;
    populateEmojis(searchInputElement.value);
}

function addEmojiToRecents(emojiChar) {
    const recentCategory = emojiData.find(cat => cat.id === "recent");
    if (!recentCategory) return;
    let emojiObjectToAdd = { emoji: emojiChar, keywords: [] };
    for (const category of emojiData) {
        if (category.id !== "recent") {
            const found = category.emojis.find(eObj => eObj.emoji === emojiChar);
            if (found) {
                emojiObjectToAdd = { ...found };
                break;
            }
        }
    }
    recentCategory.emojis = recentCategory.emojis.filter(eObj => eObj.emoji !== emojiChar);
    recentCategory.emojis.unshift(emojiObjectToAdd);
    if (recentCategory.emojis.length > MAX_RECENT_EMOJIS) {
        recentCategory.emojis.length = MAX_RECENT_EMOJIS;
    }
}

function handleEmojiClick(event) {
    const emojiButton = event.target.closest('.reaction-emoji-item');
    if (!emojiButton) return;
    const emoji = emojiButton.dataset.emoji;
    if (emoji) {
        if (currentTargetId && currentTargetType) {
            if (currentTargetType === 'doc-icon') {
                updateDocumentIcon(currentTargetId, emoji);
            } else if (currentTargetType === 'suggestion') {
                addReactionToSuggestion(currentTargetId, currentTargetType, emoji);
            } else {
                addCommentReaction(currentTargetId, currentTargetType, emoji, currentParentId);
            }
        }
        addEmojiToRecents(emoji);
        hideMenu();
    }
}

async function handleRemoveIconClick() {
    if (currentTargetType === 'doc-icon' && currentTargetId) {
        await updateDocumentIcon(currentTargetId, null);
    }
    hideMenu();
}

async function updateDocumentIcon(docId, icon) {
    const success = await supabaseClient.updateDocument(docId, { icon: icon });
    if (success) {
        updateDocumentInState(docId, { icon: icon });
        renderInitialDocList();
    }
}

function handleKeyDown(event) {
    if (!isVisible) return;
    
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        navigateGrid(event.key);
        return;
    }
    
    if (event.key === 'Enter') {
        event.preventDefault();
        selectCurrentEmoji();
        return;
    }

    if (event.key === 'Escape') {
        event.stopPropagation();
        hideMenu();
    }
}

function handleClickOutside(event) {
    if (isVisible && menuElement && !menuElement.contains(event.target) &&
        positionAnchorElement && !positionAnchorElement.contains(event.target)) {
        hideMenu();
    }
}

export function initializeReactionMenu() {
    ensureMenuDOM();
}

export function showMenu(anchorElement, targetId, targetType = 'comment', parentId = null) {
    if (!anchorElement) {
        return;
    }
    ensureMenuDOM();
    positionAnchorElement = anchorElement;
    currentTargetId = targetId;
    currentTargetType = targetType;
    currentParentId = parentId;

    if (removeIconButton) {
        removeIconButton.style.display = targetType === 'doc-icon' ? 'flex' : 'none';
    }

    populateEmojis();
    if(searchInputElement) searchInputElement.value = '';
    menuElement.style.display = 'flex';
    isVisible = true;
    positionMenu();
    if(searchInputElement) searchInputElement.focus();
    setTimeout(() => {
        if (clickOutsideListener) document.removeEventListener('mousedown', clickOutsideListener, true);
        clickOutsideListener = (e) => handleClickOutside(e);
        document.addEventListener('mousedown', clickOutsideListener, true);
        if (keydownListener) document.removeEventListener('keydown', keydownListener, true);
        keydownListener = (e) => handleKeyDown(e);
        document.addEventListener('keydown', keydownListener, true);
    }, 0);
}

export function hideMenu() {
    if (!isVisible) return;
    if (menuElement) {
        menuElement.style.display = 'none';
    }
    isVisible = false;
    currentEmojiIndex = -1;
    if (clickOutsideListener) {
        document.removeEventListener('mousedown', clickOutsideListener, true);
        clickOutsideListener = null;
    }
    if (keydownListener) {
        document.removeEventListener('keydown', keydownListener, true);
        keydownListener = null;
    }
}

export function isReactionMenuVisible() {
    return isVisible;
}

export function getReactionMenuAnchor() {
    return positionAnchorElement;
}