<?php
/*
  Barber Spes - API booking untuk XAMPP (PHP)
  ------------------------------------------------------------------
  Dipakai oleh app.html (kasir/admin) dan booking.html (customer):
    api.php?r=public/info           GET    info toko + barber yang tampil
    api.php?r=public/bookings       POST   booking baru dari customer
    api.php?r=admin/state           GET    semua data booking
    api.php?r=admin/shop            PUT    pengaturan booking
    api.php?r=admin/barbers         PUT    daftar barber
    api.php?r=admin/upload          POST   foto (JPG/PNG/WEBP)
    api.php?r=admin/bookings/{id}   PATCH  {status}  |  DELETE

  Menu admin hanya melayani komputer ini (http://localhost/...),
  karena Apache XAMPP juga bisa dibuka dari jaringan/WiFi yang sama.

  Data disimpan di folder data/ (diblokir dari browser lewat .htaccess):
    data/booking.json.php  -> toko, barber, booking
    data/uploads/          -> foto barber & contoh potongan
    data/backup/           -> salinan harian (30 hari terakhir)
*/

error_reporting(E_ALL);
ini_set('display_errors', '0'); // pesan error PHP tidak boleh merusak balasan JSON
ini_set('log_errors', '1');
date_default_timezone_set('Asia/Jakarta');

define('DATA_DIR', __DIR__ . '/data');
define('UPLOAD_DIR', DATA_DIR . '/uploads');
define('BACKUP_DIR', DATA_DIR . '/backup');
define('DB_FILE', DATA_DIR . '/booking.json.php');
define('UPLOAD_URL', 'data/uploads/');
// baris pertama file data: jika file dibuka lewat browser, PHP langsung berhenti dan isinya tidak terkirim
define('GUARD', "<?php http_response_code(404); exit; ?>\n");
define('PRIVATE_IP', '/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/');
const STATUSES = ['baru', 'konfirmasi', 'selesai', 'batal'];
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// jadwal booking: 1 customer = 1 jam per barber
const OPEN_HOUR = 8;   // jam pertama (08.00)
const CLOSE_HOUR = 23; // tutup (slot terakhir 22.00 - 23.00)
const BOOK_DAYS = 7;   // bisa booking hari ini s/d 6 hari ke depan

class ApiError extends Exception
{
    public $status;
    public function __construct($status, $message)
    {
        parent::__construct($message);
        $this->status = $status;
    }
}

function fail($status, $message)
{
    throw new ApiError($status, $message);
}

set_error_handler(function ($no, $str, $file, $line) {
    if (!(error_reporting() & $no)) return false; // dibungkam dengan @
    throw new ErrorException($str, 0, $no, $file, $line);
});

/* ------------------------------------------------------------ helper data */
function to_text($v, $max)
{
    if (!is_string($v) && !is_int($v) && !is_float($v)) return '';
    $s = preg_replace('/[\x00-\x1F\x7F]/u', ' ', (string)$v);
    if ($s === null) return ''; // bukan UTF-8 yang sah
    $s = trim($s);
    if (preg_match('/^.{0,' . (int)$max . '}/us', $s, $m)) $s = trim($m[0]);
    return $s;
}

function to_int($v, $min, $max)
{
    $n = 0.0;
    if (is_int($v) || is_float($v)) $n = round((float)$v);
    elseif (is_string($v)) {
        $d = substr(preg_replace('/\D/', '', $v), 0, 15);
        $n = $d === '' ? 0.0 : (float)$d;
    }
    if (is_nan($n) || $n < $min) $n = $min;
    if ($n > $max) $n = $max;
    return (int)$n;
}

function text_len($s)
{
    return function_exists('mb_strlen') ? mb_strlen($s, 'UTF-8') : preg_match_all('/./us', $s);
}

function is_upload_url($u)
{
    return is_string($u) && preg_match('#^data/uploads/[a-f0-9]{6,40}\.(jpg|png|webp)$#', $u) === 1;
}

function new_id()
{
    return bin2hex(random_bytes(6));
}

function now_iso()
{
    $t = microtime(true);
    return gmdate('Y-m-d\TH:i:s', (int)$t) . sprintf('.%03dZ', (int)(($t - floor($t)) * 1000));
}

function new_code($bookings)
{
    $used = [];
    foreach ($bookings as $b) if (isset($b['code'])) $used[$b['code']] = true;
    $len = 4;
    for ($i = 0; ; $i++) {
        if ($i === 2000) $len = 6; // hampir mustahil, tapi jangan sampai berputar terus
        $c = 'SPS-';
        for ($j = 0; $j < $len; $j++) $c .= CODE_CHARS[random_int(0, strlen(CODE_CHARS) - 1)];
        if (!isset($used[$c])) return $c;
    }
}

// nomor HP -> satu format (0812.. / 812.. / +62812.. -> 62812..)
function phone_digits($phone)
{
    $d = preg_replace('/\D/', '', $phone);
    if ($d !== '' && $d[0] === '0') $d = '62' . substr($d, 1);
    elseif ($d !== '' && $d[0] === '8') $d = '62' . $d;
    return $d;
}

function clean_shop($s)
{
    if (!is_array($s)) $s = [];
    $shop = [
        'name' => to_text(isset($s['name']) ? $s['name'] : null, 60),
        'phone' => to_text(isset($s['phone']) ? $s['phone'] : null, 20),
        'note' => to_text(isset($s['note']) ? $s['note'] : null, 300),
        'open' => !array_key_exists('open', $s) || $s['open'] !== false,
    ];
    if ($shop['name'] === '') $shop['name'] = 'Barber Spes';
    return $shop;
}

function clean_barbers($in)
{
    $list = [];
    $seen = [];
    foreach ($in as $b) {
        if (count($list) >= 30) break;
        if (!is_array($b)) continue;
        $id = to_text(isset($b['id']) ? $b['id'] : null, 40);
        if (!preg_match('/^[a-zA-Z0-9_-]{4,40}$/', $id) || isset($seen[$id])) $id = new_id();
        $seen[$id] = true;
        $name = to_text(isset($b['name']) ? $b['name'] : null, 40);
        if ($name === '') $name = 'Barber';
        $photo = isset($b['photo']) && is_upload_url($b['photo']) ? $b['photo'] : '';
        $ex = [];
        if (isset($b['examples']) && is_array($b['examples'])) {
            foreach ($b['examples'] as $u) if (count($ex) < 4 && is_upload_url($u)) $ex[] = $u;
        }
        $list[] = [
            'id' => $id,
            'name' => $name,
            'price' => to_int(isset($b['price']) ? $b['price'] : 0, 0, 100000000),
            'desc' => to_text(isset($b['desc']) ? $b['desc'] : null, 120),
            'active' => !array_key_exists('active', $b) || $b['active'] !== false,
            'online' => !array_key_exists('online', $b) || $b['online'] !== false,
            'photo' => $photo,
            'examples' => $ex,
        ];
    }
    return $list;
}

function default_db()
{
    return [
        'shop' => ['name' => 'Barber Spes', 'phone' => '', 'note' => '', 'open' => true],
        'barbers' => [
            // barber bawaan (fotonya ikut di data/uploads) — bisa diubah di Pengaturan
            ['id' => 'd6fb1c02ab49', 'name' => 'Haircut By Bintang', 'price' => 50000, 'desc' => '', 'active' => true, 'photo' => 'data/uploads/b1a7d0c3e5f2.jpg', 'examples' => []],
            ['id' => '66922ad62fa8', 'name' => 'Haircut by Rio', 'price' => 40000, 'desc' => '', 'active' => true, 'photo' => 'data/uploads/e10c4e8a2b6d.jpg', 'examples' => []],
        ],
        'bookings' => [],
        'recent' => [], // [ip, waktu] booking dari jaringan, 1 jam terakhir (batas anti-spam)
    ];
}

function normalize_db($d)
{
    $list = function ($k) use ($d) {
        return isset($d[$k]) && is_array($d[$k]) ? array_values(array_filter($d[$k], 'is_array')) : [];
    };
    return [
        'shop' => clean_shop(isset($d['shop']) ? $d['shop'] : []),
        'barbers' => $list('barbers'),
        'bookings' => $list('bookings'),
        'recent' => $list('recent'),
    ];
}

/* ------------------------------------------------------------ file data */
function ensure_dirs()
{
    foreach ([DATA_DIR, UPLOAD_DIR, BACKUP_DIR] as $d) {
        if (!is_dir($d) && !@mkdir($d, 0775, true) && !is_dir($d)) {
            fail(500, 'Folder data tidak bisa dibuat. Periksa izin folder aplikasi.');
        }
    }
    $rules = [
        DATA_DIR . '/.htaccess' => "# Folder data Barber Spes: tidak boleh dibuka dari browser\nRequire all denied\n",
        UPLOAD_DIR . '/.htaccess' => "# Hanya foto barber (jpg/png/webp) yang boleh dibuka dari browser\n"
            . "Require all denied\n<FilesMatch \"^[a-f0-9]+\\.(jpg|png|webp)$\">\n  Require all granted\n</FilesMatch>\n"
            . "<IfModule mod_headers.c>\n  Header set Cache-Control \"public, max-age=31536000, immutable\"\n</IfModule>\n",
    ];
    foreach ($rules as $f => $txt) if (!is_file($f)) file_put_contents($f, $txt);
}

// satu permintaan mengubah data dalam satu waktu (Apache melayani banyak permintaan sekaligus)
function with_db(callable $fn)
{
    $h = fopen(DATA_DIR . '/.lock', 'c');
    try {
        if (!flock($h, LOCK_EX)) fail(503, 'Server sedang sibuk. Coba lagi.');
        $db = load_db();
        return $fn($db);
    } finally {
        flock($h, LOCK_UN);
        fclose($h);
    }
}

function read_db_file($file)
{
    $raw = @file_get_contents($file);
    if (!is_string($raw)) return null;
    if (strncmp($raw, "\xEF\xBB\xBF", 3) === 0) $raw = substr($raw, 3); // BOM dari Notepad
    if (strncmp($raw, '<?php', 5) === 0) {
        $p = strpos($raw, '?>');
        $raw = $p === false ? '' : substr($raw, $p + 2);
    }
    $d = json_decode(trim($raw), true);
    return is_array($d) && isset($d['shop'], $d['barbers'], $d['bookings']) ? $d : null;
}

function load_db()
{
    if (!is_file(DB_FILE)) {
        $db = default_db();
        save_db($db);
        return $db;
    }
    $d = read_db_file(DB_FILE);
    if ($d !== null) return normalize_db($d);
    // file rusak: simpan salinannya, lalu pakai cadangan harian terbaru yang masih utuh
    $raw = (string)@file_get_contents(DB_FILE);
    @file_put_contents(DATA_DIR . '/booking-rusak-' . date('Ymd-His') . '.json.php', GUARD . $raw);
    error_log('[barberspes] data/booking.json.php rusak, dipulihkan dari cadangan');
    $files = glob(BACKUP_DIR . '/booking-*.json.php');
    $files = is_array($files) ? $files : [];
    rsort($files);
    foreach ($files as $f) {
        $d = read_db_file($f);
        if ($d !== null) break;
    }
    $db = $d !== null ? normalize_db($d) : default_db();
    save_db($db);
    return $db;
}

function save_db($db)
{
    // JSON_HEX_TAG: tanda < dan > ditulis sebagai < / >, jadi isian customer
    // tidak mungkin terbaca sebagai kode PHP di dalam file .php ini
    $json = json_encode($db, JSON_HEX_TAG | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    if ($json === false) fail(500, 'Data booking tidak bisa disimpan.');
    $data = GUARD . $json;
    $tmp = DB_FILE . '.tmp';
    if (file_put_contents($tmp, $data) !== strlen($data)) fail(500, 'Data booking tidak bisa disimpan. Disk penuh?');
    // ganti file lama sekaligus (tidak pernah setengah tertulis); antivirus kadang menahan file sebentar
    $ok = false;
    for ($i = 0; $i < 10 && !$ok; $i++) {
        $ok = @rename($tmp, DB_FILE);
        if (!$ok) usleep(50000);
    }
    if (!$ok) {
        if (@file_put_contents(DB_FILE, $data) !== strlen($data)) fail(500, 'Data booking tidak bisa disimpan. Coba lagi.');
        @unlink($tmp);
    }
    // salinan harian, simpan 30 terakhir
    @copy(DB_FILE, BACKUP_DIR . '/booking-' . date('Y-m-d') . '.json.php');
    $files = glob(BACKUP_DIR . '/booking-*.json.php');
    if (is_array($files) && count($files) > 30) {
        rsort($files);
        foreach (array_slice($files, 30) as $f) @unlink($f);
    }
}

function remove_unused_uploads($db)
{
    $used = [];
    foreach ($db['barbers'] as $b) {
        if (!empty($b['photo'])) $used[basename($b['photo'])] = true;
        foreach ((isset($b['examples']) && is_array($b['examples']) ? $b['examples'] : []) as $u) $used[basename($u)] = true;
    }
    // file yang baru diunggah (< 1 jam) jangan dihapus: mungkin belum sempat disimpan ke data barber
    $limit = time() - 3600;
    $names = @scandir(UPLOAD_DIR);
    foreach (is_array($names) ? $names : [] as $n) {
        if (isset($used[$n]) || !preg_match('/^[a-f0-9]+\.(jpg|png|webp)$/', $n)) continue;
        $mt = @filemtime(UPLOAD_DIR . '/' . $n);
        if ($mt !== false && $mt < $limit) @unlink(UPLOAD_DIR . '/' . $n);
    }
}

/* ------------------------------------------------------------ helper HTTP */
function read_body($max)
{
    if (isset($_SERVER['CONTENT_LENGTH']) && (int)$_SERVER['CONTENT_LENGTH'] > $max) fail(413, 'Data terlalu besar.');
    $body = file_get_contents('php://input', false, null, 0, $max + 1);
    if (!is_string($body)) $body = '';
    if (strlen($body) > $max) fail(413, 'Data terlalu besar.');
    return $body;
}

// $list: true = harus berupa daftar [..], false = harus berupa objek {..}
function read_json($max, $list)
{
    $raw = read_body($max);
    $d = json_decode($raw, true);
    $first = substr(ltrim($raw), 0, 1);
    if (!is_array($d) || $first !== ($list ? '[' : '{')) fail(400, 'Data yang dikirim tidak valid.');
    return $d;
}

function need($method, $want)
{
    if ($method !== $want) fail(405, 'Metode tidak didukung.');
}

function client_ip()
{
    return isset($_SERVER['REMOTE_ADDR']) ? (string)$_SERVER['REMOTE_ADDR'] : '';
}

function is_local_ip($ip)
{
    return $ip === '::1' || $ip === '::ffff:127.0.0.1' || strpos($ip, '127.') === 0;
}

function app_path()
{
    $p = str_replace('\\', '/', dirname(isset($_SERVER['SCRIPT_NAME']) ? $_SERVER['SCRIPT_NAME'] : '/api.php'));
    return rtrim($p, '/') . '/';
}

/* Admin: hanya dari komputer ini, lewat alamat localhost (bukan nama lain yang kebetulan
   mengarah ke komputer ini), dan hanya dari aplikasi kasir sendiri (header khusus). */
function check_admin()
{
    $host = strtolower(isset($_SERVER['HTTP_HOST']) ? (string)$_SERVER['HTTP_HOST'] : '');
    if ($host !== '' && $host[0] === '[') {
        $end = strpos($host, ']');
        $host = $end === false ? $host : substr($host, 0, $end + 1);
    } elseif (($c = strpos($host, ':')) !== false) {
        $host = substr($host, 0, $c);
    }
    if (!is_local_ip(client_ip()) || !in_array($host, ['localhost', '127.0.0.1', '[::1]'], true)) {
        fail(403, 'Menu Booking hanya bisa dikelola di komputer kasir, lewat http://localhost' . app_path());
    }
    if (!isset($_SERVER['HTTP_X_SPES_ADMIN']) || $_SERVER['HTTP_X_SPES_ADMIN'] !== '1') fail(403, 'Permintaan ditolak.');
}

// alamat komputer ini di jaringan (untuk link form booking di HP customer)
function lan_ips()
{
    $all = [];
    $s = @stream_socket_client('udp://192.0.2.1:9', $no, $str, 1); // tidak mengirim data, hanya memilih jalur jaringan utama
    if ($s) {
        $n = @stream_socket_get_name($s, false);
        fclose($s);
        if (is_string($n) && preg_match('/^(\d+\.\d+\.\d+\.\d+):\d+$/', $n, $m)) $all[] = $m[1];
    }
    $list = @gethostbynamel(gethostname());
    if (is_array($list)) $all = array_merge($all, $list);
    $out = [];
    foreach ($all as $ip) if (preg_match(PRIVATE_IP, $ip) && !in_array($ip, $out, true)) $out[] = $ip;
    return array_slice($out, 0, 3);
}

/* ------------------------------------------------------------ jadwal */
function slot_days()
{
    $out = [];
    $t = strtotime(date('Y-m-d') . ' 12:00:00');
    for ($i = 0; $i < BOOK_DAYS; $i++) $out[] = date('Y-m-d', $t + $i * 86400);
    return $out;
}

// slot yang sudah terisi (booking baru / konfirmasi) mulai hari ini: [[barberId, tanggal, jam], ...]
function taken_slots($db)
{
    $today = date('Y-m-d');
    $out = [];
    foreach ($db['bookings'] as $x) {
        if (!isset($x['date'], $x['hour'], $x['barberId'], $x['status'])) continue;
        if (!in_array($x['status'], ['baru', 'konfirmasi'], true) || $x['date'] < $today) continue;
        $out[] = [(string)$x['barberId'], (string)$x['date'], (int)$x['hour']];
    }
    return $out;
}

function slot_info($db)
{
    return [
        'open' => OPEN_HOUR, 'close' => CLOSE_HOUR, 'days' => slot_days(),
        'today' => date('Y-m-d'), 'nowHour' => (int)date('G'),
        'taken' => taken_slots($db),
    ];
}

/* ------------------------------------------------------------ API */
function handle($method, $r)
{
    if ($r === 'ping') return [200, ['ok' => true, 'app' => 'barberspes', 'version' => 2]];

    $admin = strpos($r, 'admin/') === 0;
    if ($admin) check_admin();
    ensure_dirs();

    // ---------- publik (halaman booking customer)
    if ($r === 'public/info') {
        need($method, 'GET');
        $db = with_db(function ($db) { return $db; });
        $list = [];
        foreach ($db['barbers'] as $b) {
            if (isset($b['active']) && $b['active'] === false) continue;
            $list[] = [
                'id' => isset($b['id']) ? $b['id'] : '',
                'name' => isset($b['name']) ? $b['name'] : '',
                'price' => isset($b['price']) ? $b['price'] : 0,
                'desc' => isset($b['desc']) ? $b['desc'] : '',
                'online' => !(isset($b['online']) && $b['online'] === false),
                'photo' => isset($b['photo']) ? $b['photo'] : '',
                'examples' => isset($b['examples']) && is_array($b['examples']) ? array_values($b['examples']) : [],
            ];
        }
        $s = $db['shop'];
        return [200, ['shop' => ['name' => $s['name'], 'phone' => $s['phone'], 'note' => $s['note'], 'open' => $s['open']], 'barbers' => $list, 'slots' => slot_info($db)]];
    }

    if ($r === 'public/bookings') {
        need($method, 'POST');
        $in = read_json(16384, false);
        $name = preg_replace('/\s+/u', ' ', to_text(isset($in['name']) ? $in['name'] : null, 60));
        $phone = to_text(isset($in['phone']) ? $in['phone'] : null, 20);
        $bid = to_text(isset($in['barberId']) ? $in['barberId'] : null, 40);
        $date = to_text(isset($in['date']) ? $in['date'] : null, 10);
        $hour = isset($in['hour']) && (is_int($in['hour']) || (is_string($in['hour']) && ctype_digit($in['hour']))) ? (int)$in['hour'] : -1;
        $ip = client_ip();
        return with_db(function ($db) use ($name, $phone, $bid, $date, $hour, $ip) {
            if (!$db['shop']['open']) fail(403, 'Maaf, booking online sedang ditutup.');
            $raw = preg_replace('/\D/', '', $phone);
            if (text_len($name) < 2) fail(400, 'Nama minimal 2 huruf.');
            if (strlen($raw) < 9 || strlen($raw) > 15) fail(400, 'Nomor WhatsApp tidak valid.');
            $digits = phone_digits($phone); // batas booking per nomor tidak bisa diakali dengan 0812 / 62812
            $barber = null;
            foreach ($db['barbers'] as $b) {
                if (isset($b['id']) && $b['id'] === $bid && !(isset($b['active']) && $b['active'] === false)) { $barber = $b; break; }
            }
            if ($barber === null) fail(400, 'Barber tidak tersedia. Muat ulang halaman lalu pilih lagi.');
            if (isset($barber['online']) && $barber['online'] === false) fail(400, 'Barber ini sedang tidak menerima booking online. Silakan pilih barber lain.');
            // jadwal: tanggal dalam 7 hari, jam buka, belum lewat, belum diambil orang lain
            if (!in_array($date, slot_days(), true)) fail(400, 'Pilih tanggal booking dulu ya.');
            if ($hour < OPEN_HOUR || $hour >= CLOSE_HOUR) fail(400, 'Pilih jam booking dulu ya.');
            if ($date === date('Y-m-d') && $hour <= (int)date('G')) fail(409, 'Jam itu sudah lewat. Pilih jam lain ya.');
            foreach (taken_slots($db) as $s) {
                if ($s[0] === $bid && $s[1] === $date && $s[2] === $hour) fail(409, 'Jam itu baru saja diambil orang lain. Pilih jam lain ya.');
            }
            $active = 0;
            foreach ($db['bookings'] as $x) {
                if (isset($x['phoneDigits'], $x['status']) && $x['phoneDigits'] === $digits && in_array($x['status'], ['baru', 'konfirmasi'], true)) $active++;
            }
            if ($active >= 3) fail(429, 'Nomor ini sudah punya 3 booking aktif. Hubungi kami lewat WhatsApp ya.');
            // anti-spam untuk HP di jaringan: maks. 10 booking per perangkat per jam
            $now = time();
            $recent = [];
            foreach ($db['recent'] as $x) if (isset($x[0], $x[1]) && $now - (int)$x[1] < 3600) $recent[] = [(string)$x[0], (int)$x[1]];
            if (!is_local_ip($ip)) {
                $n = 0;
                foreach ($recent as $x) if ($x[0] === $ip) $n++;
                if ($n >= 10) fail(429, 'Terlalu banyak booking dari perangkat ini. Coba lagi nanti ya.');
                $recent[] = [$ip, $now];
            }
            $db['recent'] = $recent;
            $t = now_iso();
            $bk = [
                'id' => new_id(), 'code' => new_code($db['bookings']), 'name' => $name, 'phone' => $phone, 'phoneDigits' => $digits,
                'barberId' => $bid, 'barberName' => $barber['name'], 'price' => $barber['price'],
                'date' => $date, 'hour' => $hour,
                'status' => 'baru', 'createdAt' => $t, 'updatedAt' => $t,
            ];
            $db['bookings'][] = $bk;
            save_db($db);
            return [201, ['ok' => true, 'booking' => [
                'code' => $bk['code'], 'name' => $name, 'phone' => $phone,
                'barberName' => $bk['barberName'], 'price' => $bk['price'], 'createdAt' => $t,
                'date' => $date, 'hour' => $hour,
            ]]];
        });
    }

    // ---------- admin (aplikasi kasir)
    if ($r === 'admin/state') {
        need($method, 'GET');
        $db = with_db(function ($db) { return $db; });
        return [200, ['shop' => $db['shop'], 'barbers' => $db['barbers'], 'bookings' => $db['bookings'], 'lan' => lan_ips()]];
    }

    if ($r === 'admin/shop') {
        need($method, 'PUT');
        $shop = clean_shop(read_json(16384, false));
        return with_db(function ($db) use ($shop) {
            $db['shop'] = $shop;
            save_db($db);
            return [200, $shop];
        });
    }

    if ($r === 'admin/barbers') {
        need($method, 'PUT');
        $list = clean_barbers(read_json(1048576, true));
        return with_db(function ($db) use ($list) {
            // status booking online diatur lewat admin/barber-online, jangan tertimpa editor barber
            $was = [];
            foreach ($db['barbers'] as $b) if (isset($b['id'])) $was[$b['id']] = !(isset($b['online']) && $b['online'] === false);
            foreach ($list as $i => $b) if (isset($was[$b['id']])) $list[$i]['online'] = $was[$b['id']];
            $db['barbers'] = $list;
            save_db($db);
            remove_unused_uploads($db);
            return [200, $list];
        });
    }

    if ($r === 'admin/barber-online') {
        need($method, 'PUT');
        $in = read_json(4096, false);
        $id = to_text(isset($in['id']) ? $in['id'] : null, 40);
        $on = !(isset($in['online']) && $in['online'] === false);
        return with_db(function ($db) use ($id, $on) {
            foreach ($db['barbers'] as $i => $b) {
                if (isset($b['id']) && $b['id'] === $id) {
                    $db['barbers'][$i]['online'] = $on;
                    save_db($db);
                    return [200, ['id' => $id, 'name' => $b['name'], 'online' => $on]];
                }
            }
            fail(404, 'Barber tidak ditemukan.');
        });
    }

    if ($r === 'admin/upload') {
        need($method, 'POST');
        $bytes = read_body(8 * 1048576);
        $ext = null;
        if (strlen($bytes) > 12) {
            if (substr($bytes, 0, 3) === "\xFF\xD8\xFF") $ext = 'jpg';
            elseif (substr($bytes, 0, 4) === "\x89PNG") $ext = 'png';
            elseif (substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP') $ext = 'webp';
        }
        if ($ext === null || !@getimagesizefromstring($bytes)) fail(400, 'Format gambar tidak didukung. Gunakan JPG, PNG, atau WEBP.');
        $name = bin2hex(random_bytes(9)) . '.' . $ext;
        if (file_put_contents(UPLOAD_DIR . '/' . $name, $bytes) !== strlen($bytes)) fail(500, 'Foto tidak bisa disimpan. Disk penuh?');
        return [201, ['url' => UPLOAD_URL . $name]];
    }

    if (preg_match('#^admin/bookings/([a-zA-Z0-9_-]{4,40})$#', $r, $m)) {
        $id = $m[1];
        $st = null;
        if ($method === 'PATCH') {
            $in = read_json(4096, false);
            $st = to_text(isset($in['status']) ? $in['status'] : null, 20);
            if (!in_array($st, STATUSES, true)) fail(400, 'Status tidak valid.');
        } elseif ($method !== 'DELETE') {
            fail(405, 'Metode tidak didukung.');
        }
        return with_db(function ($db) use ($id, $method, $st) {
            $i = null;
            foreach ($db['bookings'] as $k => $x) if (isset($x['id']) && $x['id'] === $id) { $i = $k; break; }
            if ($i === null) fail(404, 'Booking tidak ditemukan.');
            if ($method === 'DELETE') {
                array_splice($db['bookings'], $i, 1);
                save_db($db);
                return [200, ['ok' => true]];
            }
            $cur = $db['bookings'][$i];
            $wasActive = isset($cur['status']) && in_array($cur['status'], ['baru', 'konfirmasi'], true);
            if (!$wasActive && in_array($st, ['baru', 'konfirmasi'], true) && isset($cur['date'], $cur['hour'], $cur['barberId'])) {
                foreach (taken_slots($db) as $s) {
                    if ($s[0] === $cur['barberId'] && $s[1] === $cur['date'] && $s[2] === (int)$cur['hour']) {
                        fail(409, 'Jam booking ini sudah diisi booking lain, jadi tidak bisa diaktifkan lagi.');
                    }
                }
            }
            $db['bookings'][$i]['status'] = $st;
            $db['bookings'][$i]['updatedAt'] = now_iso();
            save_db($db);
            return [200, $db['bookings'][$i]];
        });
    }

    fail(404, 'Alamat API tidak ditemukan.');
}

/* ------------------------------------------------------------ mulai */
$status = 500;
$out = ['error' => 'Terjadi kesalahan di server.'];
try {
    $r = isset($_GET['r']) && is_string($_GET['r']) ? trim($_GET['r'], '/') : '';
    $method = isset($_SERVER['REQUEST_METHOD']) ? strtoupper((string)$_SERVER['REQUEST_METHOD']) : 'GET';
    list($status, $out) = handle($method, $r);
} catch (ApiError $e) {
    $status = $e->status;
    $out = ['error' => $e->getMessage()];
} catch (Throwable $e) {
    error_log('[barberspes] ' . $e->getMessage() . ' di ' . $e->getFile() . ':' . $e->getLine());
}
restore_error_handler();
while (ob_get_level() > 0 && @ob_end_clean()) {
}
http_response_code($status);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$json = json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
echo $json === false ? '{"error":"Terjadi kesalahan di server."}' : $json;
