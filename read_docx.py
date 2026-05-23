import zipfile
import xml.etree.ElementTree as ET
import sys

def read_docx(path):
    with zipfile.ZipFile(path) as docx:
        tree = ET.parse(docx.open('word/document.xml'))
        root = tree.getroot()
        
        # XML namespaces
        ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
        
        text = []
        for paragraph in root.iter('{%s}p' % ns['w']):
            parts = [node.text for node in paragraph.iter('{%s}t' % ns['w']) if node.text]
            if parts:
                text.append(''.join(parts))
            else:
                text.append('') # preserve newlines for empty paragraphs
        return '\n'.join(text)

if __name__ == '__main__':
    with open('prd_output.txt', 'w', encoding='utf-8') as f:
        f.write(read_docx(sys.argv[1]))
