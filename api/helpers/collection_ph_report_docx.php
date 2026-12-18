<?php
declare(strict_types=1);

/** Fill existing content locations in the approved PH Word template. */
function collectionPhReportDocx(array $payload): void
{
    if (!class_exists(ZipArchive::class) || !class_exists(DOMDocument::class)) {
        sendResponse(500, 'Komponen pembuat dokumen Word tidak tersedia di server.', null);
    }

    $template = __DIR__ . '/../templates/PH(2).docx';
    if (!is_file($template)) {
        sendResponse(500, 'Template laporan PH belum tersedia di server.', null);
    }

    $cells = $payload['cells'] ?? null;
    $paragraphs = $payload['paragraphs'] ?? null;
    $rowCounts = $payload['row_counts'] ?? [];
    if (!is_array($cells) || !is_array($paragraphs) || !is_array($rowCounts) || count($cells) > 5000 || count($rowCounts) > 8) {
        sendResponse(400, 'Data pengisian template tidak valid.', null);
    }
    foreach ($rowCounts as $tableIndex => $rowCount) {
        if (!in_array((int) $tableIndex, range(0, 7), true) || filter_var($rowCount, FILTER_VALIDATE_INT) === false || (int) $rowCount < 1 || (int) $rowCount > 500) {
            sendResponse(400, 'Jumlah baris tambahan template tidak valid.', null);
        }
    }

    $tempPath = tempnam(sys_get_temp_dir(), 'ph-report-');
    if ($tempPath === false || !copy($template, $tempPath)) {
        sendResponse(500, 'Template laporan PH gagal disiapkan.', null);
    }

    $zip = new ZipArchive();
    if ($zip->open($tempPath) !== true) {
        @unlink($tempPath);
        sendResponse(500, 'Template Word tidak dapat dibuka.', null);
    }

    $xml = $zip->getFromName('word/document.xml');
    if (!is_string($xml)) {
        $zip->close();
        @unlink($tempPath);
        sendResponse(500, 'Isi template Word tidak ditemukan.', null);
    }

    $document = new DOMDocument();
    $document->preserveWhiteSpace = true;
    $document->formatOutput = false;
    if (!$document->loadXML($xml, LIBXML_NONET)) {
        $zip->close();
        @unlink($tempPath);
        sendResponse(500, 'Struktur template Word tidak dapat dibaca.', null);
    }

    $wordNs = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    $body = $document->getElementsByTagNameNS($wordNs, 'body')->item(0);
    if (!$body instanceof DOMElement) {
        $zip->close();
        @unlink($tempPath);
        sendResponse(500, 'Bagian isi template Word tidak ditemukan.', null);
    }

    $tables = [];
    $bodyParagraphs = [];
    foreach ($body->childNodes as $child) {
        if (!$child instanceof DOMElement) continue;
        if ($child->namespaceURI === $wordNs && $child->localName === 'tbl') $tables[] = $child;
        if ($child->namespaceURI === $wordNs && $child->localName === 'p') $bodyParagraphs[] = $child;
    }

    $directChildren = static function (DOMElement $parent, string $localName) use ($wordNs): array {
        $found = [];
        foreach ($parent->childNodes as $child) {
            if ($child instanceof DOMElement && $child->namespaceURI === $wordNs && $child->localName === $localName) $found[] = $child;
        }
        return $found;
    };

    $replaceParagraph = static function (DOMElement $paragraph, string $text, bool $removeHighlight = false) use ($document, $wordNs, $directChildren): void {
        $properties = $directChildren($paragraph, 'pPr')[0] ?? null;
        $runs = $directChildren($paragraph, 'r');
        $runProperties = null;
        foreach ($runs as $run) {
            $props = $directChildren($run, 'rPr');
            if ($props) { $runProperties = $props[0]->cloneNode(true); break; }
        }
        foreach (iterator_to_array($paragraph->childNodes) as $child) {
            if ($child !== $properties) $paragraph->removeChild($child);
        }
        $run = $document->createElementNS($wordNs, 'w:r');
        if ($runProperties instanceof DOMElement && $removeHighlight) {
            foreach (iterator_to_array($runProperties->childNodes) as $property) {
                if ($property instanceof DOMElement && $property->namespaceURI === $wordNs && $property->localName === 'highlight') {
                    $runProperties->removeChild($property);
                }
            }
        }
        if (!$runProperties instanceof DOMElement) $runProperties = $document->createElementNS($wordNs, 'w:rPr');
        foreach (iterator_to_array($runProperties->childNodes) as $property) {
            if ($property instanceof DOMElement && $property->namespaceURI === $wordNs && in_array($property->localName, ['sz', 'szCs'], true)) {
                $runProperties->removeChild($property);
            }
        }
        $fontSize = $document->createElementNS($wordNs, 'w:sz');
        $fontSize->setAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'w:val', '22');
        $runProperties->appendChild($fontSize);
        $complexFontSize = $document->createElementNS($wordNs, 'w:szCs');
        $complexFontSize->setAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'w:val', '22');
        $runProperties->appendChild($complexFontSize);
        $run->appendChild($runProperties);
        $parts = explode("\n", $text);
        foreach ($parts as $index => $part) {
            if ($index > 0) $run->appendChild($document->createElementNS($wordNs, 'w:br'));
            if ($part !== '') {
                $textNode = $document->createElementNS($wordNs, 'w:t');
                $textNode->setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
                $textNode->appendChild($document->createTextNode($part));
                $run->appendChild($textNode);
            }
        }
        if ($properties && $properties->nextSibling) $paragraph->insertBefore($run, $properties->nextSibling);
        else $paragraph->appendChild($run);
    };

    // Tables A–H may need extra data rows. Clone the template's final row so
    // the document keeps its existing table layout and formatting.
    $w14Ns = 'http://schemas.microsoft.com/office/word/2010/wordml';
    foreach ($rowCounts as $tableIndex => $dataRowCount) {
        $tableIndex = (int) $tableIndex;
        if (!isset($tables[$tableIndex])) continue;
        $requiredTotalRows = (int) $dataRowCount + 1; // include the header row
        $rows = $directChildren($tables[$tableIndex], 'tr');
        if (!$rows) continue;
        $styleRow = $rows[count($rows) - 1];
        while (count($rows) < $requiredTotalRows) {
            $newRow = $styleRow->cloneNode(true);
            if (!$newRow instanceof DOMElement) break;
            foreach ($newRow->getElementsByTagNameNS($wordNs, 'p') as $clonedParagraph) {
                if (!$clonedParagraph instanceof DOMElement) continue;
                foreach (['paraId', 'textId'] as $attribute) {
                    if ($clonedParagraph->hasAttributeNS($w14Ns, $attribute)) {
                        $clonedParagraph->setAttributeNS($w14Ns, 'w14:' . $attribute, strtoupper(bin2hex(random_bytes(4))));
                    }
                }
            }
            $tables[$tableIndex]->appendChild($newRow);
            $rows = $directChildren($tables[$tableIndex], 'tr');
        }
    }

    foreach ($cells as $cellEntry) {
        if (!is_array($cellEntry)) continue;
        $tableIndex = filter_var($cellEntry['table'] ?? null, FILTER_VALIDATE_INT);
        $rowIndex = filter_var($cellEntry['row'] ?? null, FILTER_VALIDATE_INT);
        $columnIndex = filter_var($cellEntry['column'] ?? null, FILTER_VALIDATE_INT);
        if ($tableIndex === false || $rowIndex === false || $columnIndex === false || !isset($tables[$tableIndex])) continue;
        $rows = $directChildren($tables[$tableIndex], 'tr');
        if (!isset($rows[$rowIndex])) continue;
        $columns = $directChildren($rows[$rowIndex], 'tc');
        if (!isset($columns[$columnIndex])) continue;
        $cellParagraphs = $directChildren($columns[$columnIndex], 'p');
        if (!$cellParagraphs) {
            $cellParagraphs[] = $document->createElementNS($wordNs, 'w:p');
            $columns[$columnIndex]->appendChild($cellParagraphs[0]);
        }
        $removeHighlight = $tableIndex === 0 && $rowIndex === 6 && $columnIndex === 1;
        $replaceParagraph($cellParagraphs[0], (string) ($cellEntry['text'] ?? ''), $removeHighlight);
        foreach (array_slice($cellParagraphs, 1) as $extraParagraph) $replaceParagraph($extraParagraph, '');
    }

    foreach ($paragraphs as $paragraphEntry) {
        if (!is_array($paragraphEntry)) continue;
        $index = filter_var($paragraphEntry['index'] ?? null, FILTER_VALIDATE_INT);
        if ($index === false || !isset($bodyParagraphs[$index])) continue;
        $replaceParagraph($bodyParagraphs[$index], (string) ($paragraphEntry['text'] ?? ''));
    }

    $updatedXml = $document->saveXML();
    if (!is_string($updatedXml) || !$zip->deleteName('word/document.xml') || !$zip->addFromString('word/document.xml', $updatedXml)) {
        $zip->close();
        @unlink($tempPath);
        sendResponse(500, 'Template Word gagal diisi.', null);
    }
    $zip->close();

    $fileName = preg_replace('/[^A-Za-z0-9_-]/', '_', (string) ($payload['filename'] ?? 'Laporan_PH')) ?: 'Laporan_PH';
    $fileName = substr($fileName, 0, 120) . '.docx';
    header_remove('Content-Type');
    header('Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    header('Content-Disposition: attachment; filename="' . $fileName . '"');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('Content-Length: ' . (string) filesize($tempPath));
    readfile($tempPath);
    @unlink($tempPath);
    exit;
}
