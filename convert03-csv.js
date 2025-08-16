const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");
const iconv = require("iconv-lite");
const fastcsv = require("fast-csv");

const INPUT_FILE = "./20250814.csv"; // 読み込み元
const baseName = path.basename(INPUT_FILE, path.extname(INPUT_FILE));

// 佐川対象商品コード（追加しやすい形）
const sagawaCodes = [
  "SACC", "SLOZZ", "X2Pro", "X1Pro",
  "POT-750", "POT-1100", "FRM-01", "STV-01", "CUP-375"
];

// 商品番号と商品名の対応表
const productMap = {
  "SKA-002-3SET": "韓国あかすり 三点セット",
  "wipes-6": "アルコール除菌シート6個",
  "wipes": "アルコール除菌シート6個",
  "kids-001": "おくるみガーゼ",
  "socks-1": "キッズソックス",
  "mask-06-5": "3Dマスク",
  "compass1612950123": "ベビーシーツ"
};

// データ格納用
const jppostResults = [];
const sagawaResults = [];

fs.createReadStream(INPUT_FILE)
  .pipe(iconv.decodeStream("Shift_JIS"))
  .pipe(csv())
  .on("data", (row) => {
    // --- 郵便番号 ---
    let zipNum = `${row["送付先郵便番号1"] || ""}${row["送付先郵便番号2"] || ""}`
      .replace(/\D/g, "")
      .padStart(7, "0");
    const zip = `${zipNum.slice(0, 3)}-${zipNum.slice(3)}`;

    // --- 氏名 ---
    const name = `${row["送付先姓"] || ""} ${row["送付先名"] || ""}`.trim();
    const honorific = "様";

    // --- 住所分割 ---
    const addr1 = row["送付先住所都道府県"] || "";
    let addr2 = "";
    let addr3 = "";
    const cityWard = row["送付先住所郡市区"] || "";
    const match = cityWard.match(/^(.*?[市区郡])(.*)$/);
    if (match) {
      addr2 = match[1];
      addr3 = match[2];
    } else {
      addr2 = cityWard;
    }

    // --- 残り住所とマンション名 ---
    const restAddr = row["送付先住所それ以降の住所"] || "";
    let addr3Extra = restAddr;
    let addr4 = "";
    const aptMatch = restAddr.match(/(.*?)([^ ]*(マンション|アパート|ハイツ|コーポ).*)/);
    if (aptMatch) {
      addr3Extra = aptMatch[1].trim();
      addr4 = aptMatch[2].trim();
    }
    if (addr3Extra) {
      addr3 = `${addr3} ${addr3Extra}`.trim();
    }

    // --- 商品番号 → 商品名 ---
    const productCode = row["商品番号"] || "";
    const item = productMap[productCode] || productCode;

    // --- 佐川か判定 ---
    const isSagawa = sagawaCodes.some(code => productCode.includes(code));

    if (isSagawa) {
      // 電話番号まとめ（0を頭につけて、ハイフンなし、11桁固定）
      let phone = [
        row["送付先電話番号1"] || "",
        row["送付先電話番号2"] || "",
        row["送付先電話番号3"] || ""
      ].join("").replace(/\D/g, ""); // 数字のみ
      if (!phone.startsWith("0")) {
        phone = "0" + phone;
      }
      phone = phone.padEnd(11, "0").slice(0, 11);

      sagawaResults.push({
        お届け先郵便番号: zip,
        お届け先氏名: name,
        お届け先敬称: honorific,
        お届け先住所1行目: addr1,
        お届け先住所2行目: addr2,
        お届け先住所3行目: addr3,
        お届け先住所4行目: addr4,
        内容品: item,
        送付先電話番号: phone
      });
    } else {
      jppostResults.push({
        お届け先郵便番号: zip,
        お届け先氏名: name,
        お届け先敬称: honorific,
        お届け先住所1行目: addr1,
        お届け先住所2行目: addr2,
        お届け先住所3行目: addr3,
        お届け先住所4行目: addr4,
        内容品: item
      });
    }
  })
  .on("end", () => {
    // --- クリックポスト出力 ---
    if (jppostResults.length > 0) {
      const jppostFile = `./jppost-${baseName}-cd.csv`;
      const ws1 = fs.createWriteStream(jppostFile);
      fastcsv.write(jppostResults, { headers: true }).pipe(ws1)
        .on("finish", () => console.log(`✅ クリックポスト用CSV作成: ${jppostFile}`));
    }

    // --- 佐川出力（データがある場合のみ） ---
    if (sagawaResults.length > 0) {
      const sagawaFile = `./sagawa-${baseName}-cd.csv`;
      const ws2 = fs.createWriteStream(sagawaFile);
      fastcsv.write(sagawaResults, { headers: true }).pipe(ws2)
        .on("finish", () => console.log(`✅ 佐川用CSV作成: ${sagawaFile}`));
    } else {
      console.log("⚠️ 佐川用データなし。CSV作成スキップ。");
    }
  });
