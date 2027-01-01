# Brief: Puzzle Langsung di Map

Panggil file ini dari chat, lalu tulis satu kalimat tentang konsepnya. Contoh: `Pakai @docs/bikin-puzzle-map.md. Konsep: empat pemain menyetel lensa mercusuar supaya kapal bisa lewat saat berkabut. Agak susah.`

Kalau DM minta **gambaran dulu**, berhenti setelah menunjukkan sketsa, aturan, dan satu contoh langkah. Kalau DM bilang **bikin** atau **gas**, lanjut ke aset, implementasi, dan pengujian. Jumlah pemain, tingkat kesulitan, dan cara main yang disebut di chat mengalahkan default di bawah.

## Mulai dari keputusan pemain

- Default: satu puzzle desktop di satu scene, empat pemain, tingkat menengah ke sulit. Pemain membuka atau mengendalikan objek **dari battle map**. Panel DM terpisah untuk pasang map, membagikan peran, memulai, dan mengulang. Tambahkan token minigame atau layar penuh pemain hanya jika diminta.
- Beri tiap orang **keputusan yang mengubah papan**. Misalnya tiap tuas punya efek samping berbeda atau tiap alat punya informasi dan tindakan yang cuma bisa dipakai pemiliknya. Hindari peran yang cuma menyampaikan satu petunjuk atau menekan tombol persetujuan.
- Jelaskan satu langkah konkret: apa yang pemain klik, efek mana yang kelihatan sebelum konfirmasi, apa yang ikut berubah untuk pemain lain, serta kapan tim menang atau gagal. Tambahkan batas yang bikin mereka harus memilih, seperti energi, urutan, atau jatah aksi. Biarkan pratinjau gratis kalau masuk akal.
- Untuk puzzle tetap, periksa solusi tiap papan dan pastikan tim bisa menang dalam batas aksi. Kalau empat peran wajib berkontribusi, uji apakah papan masih bisa diselesaikan dengan salah satu peran dihilangkan. Untuk hasil acak, uji banyak seed dan jangan tampilkan susunan yang buntu sejak awal.

## Buat map supaya mekanik dan gambar nyambung

1. Cari dua atau tiga referensi visual dari sumber asal. Ambil pelajaran yang spesifik, misalnya tepi sungai berlapis batu, pencahayaan lembut dari atas, atau siluet objek yang tetap jelas saat ditutup token. Catat tautannya. Pakai aset pihak ketiga hanya jika lisensinya sesuai, dan simpan atribusi yang diwajibkan.
2. Gambar sketsa posisi sebelum mengerjakan ilustrasi. Tetapkan rasio map, pusat objek yang bisa diklik, ukuran, arah jalur, dan titik masuk/keluar. Catat koordinat dalam persen atau satu sistem koordinat map, misalnya poros A pada `(450, 236)` di kanvas `1100 × 715`. Letak pada gambar, area klik, dan animasi harus punya acuan yang sama.
3. Buat ilustrasi lingkungan **top-down, tanpa grid bawaan**. Untuk hasil seperti Jembatan Bergeser, pakai sketsa sendiri sebagai referensi tata letak di ImageGen. Minta material yang spesifik, detail yang tidak berulang, dan area jalan yang mudah dibaca. Untuk peta sungai, minta batu berlapis lumut, tanah lembap, akar, dan arus yang berbelok di sekitar pilar. Hindari perspektif miring, tulisan, bingkai, cahaya berlebihan, dan objek interaktif yang dipanggang ke gambar dalam posisi yang salah.
4. Simpan lingkungan tetap sebagai WebP di `public/maps/`. Buat pintu, jarum, platform, lampu, dan objek bergerak sebagai lapisan terpisah. Cek pusat dan tepinya terhadap ilustrasi di browser. Kalau gambar baru meleset dari sketsa, sesuaikan koordinat dan konektor sebelum menganggap map siap.

## Sambungkan ke aplikasi

- Gunakan alur scene dan Socket.IO yang sudah ada. Server menyimpan ronde, memeriksa hak kontrol, jatah, dan apakah papan sudah berubah sejak pratinjau. Pemain boleh melihat pratinjau lokal tanpa mengubah papan bersama. Setelah aksi dikonfirmasi, semua pemain di scene melihat hasil yang sama.
- Tempatkan kontrol dekat objeknya di map. Gunakan label singkat atau ikon dengan nama aksesibel, dan pastikan klik, geser kamera, zoom, serta drag token tetap dapat dipakai. Beri DM cara mengganti pemain yang putus koneksi tanpa membuang progres jika mekaniknya memungkinkan.
- Pisahkan informasi privat dari data publik yang dikirim server. Kalau jawaban perlu disimpan untuk DM, taruh di catatan DM atau kirim pada tampilan DM secara terpisah. Jangan masukkan jawaban di bundle pemain.
- Uji jalur normal: DM memasang map, semua peran diisi, pemain klik objek asli, pratinjau cuma terlihat di layar sendiri, aksi tersinkron, dan ronde bisa menang, gagal, atau diulang. Jalankan build dan tes yang terkait. Cek setidaknya sekali di browser desktop dengan map dan UI sungguhan.

## Contoh di repo ini

- [Jembatan Bergeser](../src/BridgeMapPlay.tsx) untuk kontrol langsung di map dan pratinjau lokal.
- [Aturan jembatan](../server/shifting-bridge.ts) untuk validasi aksi, pembagian tuas, dan hasil ronde.
- [Tes jembatan](../tests/shifting-bridge.test.mjs) untuk membuktikan jumlah langkah dan sinkronisasi empat pemain.
- [Peta sungai](../public/maps/jembatan-bergeser.webp) sebagai contoh ilustrasi tetap dengan mekanisme yang dirender terpisah.

Saat selesai, beri DM langkah membuka puzzle, sebutkan hasil tes, dan tampilkan screenshot dari layar pemain. Tautkan file peta dan referensi visual yang benar-benar dipakai.
