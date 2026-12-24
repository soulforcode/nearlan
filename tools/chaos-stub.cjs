// Yalnız rastgele tıklama denemesinde yüklenir: tarayıcı, klasör, pano ve dosya pencereleri gerçekten açılmasın.
const { shell, clipboard, dialog } = require('electron');
const off = (o, names, value) => { for (const n of names) Object.defineProperty(o, n, { value: () => value, configurable: true }); };
off(shell, ['openExternal', 'openPath'], Promise.resolve(''));
off(shell, ['showItemInFolder', 'beep'], undefined);
off(clipboard, ['writeText'], undefined);
off(dialog, ['showOpenDialog'], Promise.resolve({ canceled: true, filePaths: [] }));
off(dialog, ['showMessageBox'], Promise.resolve({ response: 1 }));
