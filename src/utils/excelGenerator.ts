import * as XLSX from 'xlsx-js-style';
import { useStore } from '../store';
import { getFriendlyColorName } from './colorNames';
import { generatePartsList, generateHardwareList, generateEdgeBandingList } from './manufacturing';
import { calculateClosetDualQuote } from './closetPricing';

export const exportToExcel = () => {
  const state = useStore.getState();
  const {
    edgeBandingThicknessCabinets,
    edgeBandingThicknessFronts,
    customTextures,
  } = state;

  const kerf = 3.2; // mm
  const hplOversize = 20; // mm

  const parts = generatePartsList(state);
  const hardware = generateHardwareList(state);
  const edgeBanding = generateEdgeBandingList(
    parts,
    edgeBandingThicknessFronts || 1.0,
    edgeBandingThicknessCabinets || 1.0
  );
  const quote = calculateClosetDualQuote();

  const dataPlacas: any[] = [];
  const dataHPL: any[] = [];

  const getTextureName = (urlOrColor: string) => getFriendlyColorName(urlOrColor, customTextures);

  parts.forEach((p) => {
    if (p.material === 'Tubo Metálico Ovalado') return;
    const mod = state.modules.find((m) => m.id === p.moduleId);
    const useBalancer = mod?.overrides?.hplBalancer ?? state.hplBalancer ?? true;
    const gabName = `Gabinete ${(p.moduleIndex ?? 0) + 1}`;
    const decorName = getTextureName(p.material);
    const isHpl = Boolean(p.isHpl);
    const isBack = p.materialCategory === 'backs' || p.thickness <= 6;

    if (isHpl && !isBack) {
      dataHPL.push({
        Gabinete: gabName,
        Pieza: `${p.name} (Cara)`,
        Material: 'HPL / Abet Laminati',
        Decorativo: decorName,
        'Largo Corte HPL (mm)': (p.length + hplOversize).toFixed(1),
        'Ancho Corte HPL (mm)': (p.width + hplOversize).toFixed(1),
        Cantidad: p.qty,
      });
      dataHPL.push({
        Gabinete: gabName,
        Pieza: useBalancer ? `${p.name} (Trascara / Balanceador)` : `${p.name} (Trascara HPL)`,
        Material: useBalancer ? 'HPL Balanceador' : 'HPL / Abet Laminati',
        Decorativo: useBalancer ? 'Blanco 0.9mm' : decorName,
        'Largo Corte HPL (mm)': (p.length + hplOversize).toFixed(1),
        'Ancho Corte HPL (mm)': (p.width + hplOversize).toFixed(1),
        Cantidad: p.qty,
      });
    }

    dataPlacas.push({
      Gabinete: gabName,
      Pieza: p.name,
      Material: isHpl ? 'MDF Desnudo (Sustrato HPL)' : (isBack ? 'Durolac / MDF 3mm' : 'Melamina'),
      Decorativo: isHpl ? `${decorName} (HPL)` : decorName,
      'Cortes Totales': p.qty,
      Cantidad: p.qty,
      'Largo (mm)': p.length.toFixed(1),
      'Ancho (mm)': p.width.toFixed(1),
      'Veta (Orientación)': p.grainDirection === 'horizontal' ? 'Horizontal' : 'Vertical',
      'Espesor (mm)': p.thickness.toFixed(1),
      'Tapacanto Largo 1': p.edgeL1 ? 'Sí' : 'No',
      'Tapacanto Largo 2': p.edgeL2 ? 'Sí' : 'No',
      'Tapacanto Ancho 1': p.edgeW1 ? 'Sí' : 'No',
      'Tapacanto Ancho 2': p.edgeW2 ? 'Sí' : 'No',
      Notas: p.notes || '',
    });
  });

  // Hoja 3: Rendimiento, Compras, Herrajes y Presupuesto Estimado (Fuente Única: manufacturing + closetPricing)
  const dataBoM: any[] = [];

  quote.b2bItems
    .filter((it) => it.category === 'tableros')
    .forEach((it) => {
      dataBoM.push({
        Categoria: 'Tableros',
        Item: it.name,
        Cantidad: it.qty,
        Unidad: it.unit,
        Detalles: `${it.detail} · Ref: $${it.unitCostClp.toLocaleString('es-CL')}/u`,
      });
    });

  edgeBanding.forEach((eb) => {
    dataBoM.push({
      Categoria: 'Tapacantos',
      Item: eb.Item,
      Cantidad: eb.Cantidad,
      Unidad: eb.Unidad,
      Detalles: eb.Notas,
    });
  });

  dataBoM.push({
    Categoria: 'Mecanizado',
    Item: 'Descuento de Sierra (Kerf)',
    Cantidad: kerf,
    Unidad: 'mm',
    Detalles: 'Aplicado en software de Nesting',
  });

  hardware.forEach((hw) => {
    dataBoM.push({
      Categoria: hw.Especialidad || 'Herrajes',
      Item: hw.Item,
      Cantidad: hw.Cantidad,
      Unidad: hw.Unidad,
      Detalles: hw.Ubicación || '',
    });
  });

  dataBoM.push(
    {
      Categoria: 'Presupuesto B2B',
      Item: 'TOTAL COSTO DIRECTO B2B (NETO)',
      Cantidad: 1,
      Unidad: 'Global',
      Detalles: `$${quote.totalB2BNetoClp.toLocaleString('es-CL')} CLP`,
    },
    {
      Categoria: 'Presupuesto B2B',
      Item: 'TOTAL COSTO DIRECTO B2B (IVA INCL.)',
      Cantidad: 1,
      Unidad: 'Global',
      Detalles: `$${quote.totalB2BBrutoClp.toLocaleString('es-CL')} CLP`,
    }
  );

  
  const wb = XLSX.utils.book_new();
  const wsPlacas = XLSX.utils.json_to_sheet(dataPlacas);
  const wsHPL = XLSX.utils.json_to_sheet(dataHPL);
  const wsBoM = XLSX.utils.json_to_sheet(dataBoM);

  // Styling function
  const applyStyles = (ws, colWidths) => {
    if (!ws['!ref']) return;
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const address = XLSX.utils.encode_col(C) + "1"; // Header row
      if (!ws[address]) continue;
      ws[address].s = {
        fill: { patternType: "solid", fgColor: { rgb: "F97316" } }, // Orange 500
        font: { bold: true, color: { rgb: "FFFFFF" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: {
          top: { style: "thin", color: { auto: 1 } },
          bottom: { style: "thin", color: { auto: 1 } },
          left: { style: "thin", color: { auto: 1 } },
          right: { style: "thin", color: { auto: 1 } }
        }
      };
    }

    // Apply borders to all other cells
    for (let R = range.s.r + 1; R <= range.e.r; ++R) {
      for (let C = range.s.c; C <= range.e.c; ++C) {
        const address = XLSX.utils.encode_cell({ c: C, r: R });
        if (!ws[address]) continue;
        
        ws[address].s = ws[address].s || {};
        ws[address].s.border = {
          top: { style: "thin", color: { rgb: "CCCCCC" } },
          bottom: { style: "thin", color: { rgb: "CCCCCC" } },
          left: { style: "thin", color: { rgb: "CCCCCC" } },
          right: { style: "thin", color: { rgb: "CCCCCC" } }
        };
        ws[address].s.alignment = { vertical: "center" };
      }
    }

    ws['!cols'] = colWidths.map(w => ({ wch: w }));
  };

  applyStyles(wsPlacas, [15, 20, 25, 35, 10, 15, 15, 15, 20, 20, 20, 20, 25, 20, 10]);
  applyStyles(wsHPL, [15, 25, 25, 30, 20, 20, 10]);
  applyStyles(wsBoM, [15, 55, 15, 20, 45]);

  XLSX.utils.book_append_sheet(wb, wsPlacas, "1_Corte_Sierra");
  XLSX.utils.book_append_sheet(wb, wsHPL, "2_Corte_HPL");
  XLSX.utils.book_append_sheet(wb, wsBoM, "3_BOM_y_Herrajes");
  
  XLSX.writeFile(wb, "Ingenieria_Mueble_CAD_CAM.xlsx");
};