import { registerCatalog, type Catalog } from "@/lib/translate";
import es from "./es.json";
import fr from "./fr.json";
import it from "./it.json";
import ru from "./ru.json";
import zh from "./zh.json";

// The server renders for whoever asks, so it holds every catalog. Imported
// for its effect by whatever translates on the server.
registerCatalog("es", es as Catalog);
registerCatalog("fr", fr as Catalog);
registerCatalog("it", it as Catalog);
registerCatalog("ru", ru as Catalog);
registerCatalog("zh", zh as Catalog);
