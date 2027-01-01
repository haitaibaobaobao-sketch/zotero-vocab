var ZoteroVocab;

function log(msg) {
	Zotero.debug("Zotero 生词本: " + msg);
}

function install() {
	log("Installed");
}

async function startup({ id, version, rootURI }) {
	log("Starting " + version);
	Services.scriptloader.loadSubScript(rootURI + "vocab.js");
	ZoteroVocab.init({ id, version, rootURI });
	ZoteroVocab.addToAllWindows();
	ZoteroVocab.registerReader();
}

function onMainWindowLoad({ window }) {
	if (ZoteroVocab) ZoteroVocab.addToWindow(window);
}

function onMainWindowUnload({ window }) {
	if (ZoteroVocab) ZoteroVocab.removeFromWindow(window);
}

function shutdown() {
	if (ZoteroVocab) {
		ZoteroVocab.unregisterReader();
		ZoteroVocab.removeFromAllWindows();
	}
	ZoteroVocab = undefined;
}

function uninstall() {
	log("Uninstalled");
}
