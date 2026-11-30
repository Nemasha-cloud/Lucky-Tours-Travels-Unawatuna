import os, glob, re

js_path = r'd:\Lucky Tours\assets\js\destinations-data.js'
with open(js_path, 'r', encoding='utf-8') as f:
    c = f.read()

imgs = re.findall(r'Img/[a-zA-Z0-9_\-\. %]+', c)
print('destinations-data.js images count:', len(imgs))
print('Unique images in destinations-data.js:', set(imgs))
