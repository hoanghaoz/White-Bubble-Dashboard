# White Bubble Dashboard

Mẫu dashboard quản lý bán hàng (cửa hàng demo **Daymark Supply**): đơn hàng, kho, khách hàng, nhập hàng, báo cáo. Viết bằng HTML + CSS + JavaScript thuần, không cần cài gói hay build.

![Dashboard](docs/screenshots/dashboard.png)

## Điểm nhận diện giao diện

- Phong cách "bong bóng trắng": nền xám xanh nhạt, khối bo tròn, đổ bóng nổi và lõm mềm.
- Thanh điều hướng dạng viên nang bên trái, mục đang chọn tách ra thành một "bong bóng".
- Menu con nằm trong khung lõm, ô tìm kiếm khoét vào cạnh trên của khung chính.
- Có giao diện sáng / tối, dùng được trên điện thoại (thanh điều hướng chuyển xuống đáy).

## Chạy

Mở thẳng file `index.html` bằng trình duyệt, hoặc chạy server tĩnh:

```bash
python3 -m http.server 8000
# rồi mở http://localhost:8000
```

**Đăng nhập:** đây là đăng nhập giả lập, nhập email bất kỳ đúng định dạng (vd. `demo@example.com`) và mật khẩu bất kỳ.

## Ảnh giao diện

### Đăng nhập

![Đăng nhập](docs/screenshots/login.png)

### Giao diện tối

![Dashboard tối](docs/screenshots/dashboard-dark.png)

### Báo cáo bán hàng

![Báo cáo bán hàng](docs/screenshots/sales-reports.png)

### Đơn hàng

![Đơn hàng](docs/screenshots/orders.png)

### Tạo đơn

![Tạo đơn](docs/screenshots/create-order.png)

### Sản phẩm

![Sản phẩm](docs/screenshots/products.png)

### Kho

![Kho](docs/screenshots/inventory.png)

### Khách hàng

![Khách hàng](docs/screenshots/customers.png)

### Thành viên

![Thành viên](docs/screenshots/team.png)

### Cài đặt

![Cài đặt](docs/screenshots/settings.png)

### Điện thoại

<img src="docs/screenshots/mobile.png" alt="Giao diện điện thoại" width="390">

## Chức năng

| Nhóm | Trang |
| --- | --- |
| Tổng quan | Dashboard, Sales Reports, Product Reports, Activity |
| Bán hàng | Orders, Create Order, Payments, Returns, Discounts |
| Hàng hóa | Products, Categories, Inventory, Stock Movements, Suppliers, Purchase Orders |
| Khách hàng | All Customers, Segments |
| Quản trị | Team Members, Roles & Permissions, Invitations, Notifications, Settings, Components |

Ngoài ra: tìm kiếm toàn cục (`Ctrl K` / `⌘ K`), xuất CSV, nhập sản phẩm từ CSV, đổi tiền tệ hiển thị (USD, EUR, GBP, VND).

## Dữ liệu

Toàn bộ là dữ liệu mẫu, lưu trong `localStorage` của trình duyệt. Không có backend. Xóa dữ liệu trang web là mất các thay đổi; muốn giữ thì xuất file backup JSON trong ứng dụng.

## Cấu trúc

```
index.html          Khung trang và màn hình đăng nhập
js/app.js           Nội dung các trang, hộp thoại, tìm kiếm
js/store.js         Dữ liệu mẫu và nghiệp vụ (localStorage)
js/script.js        Điều hướng, menu, đường viền khung
js/login.js         Đăng nhập và hiệu ứng chuyển cảnh
js/motion.js        Hiệu ứng chuyển động
js/selects.js       Ô chọn tùy biến
js/theme.js         Chuyển sáng / tối
css/                Kiểu dáng (theme.css cho màu, styles.css cho nền tảng)
images/             Icon, ảnh sản phẩm, ảnh người
fonts/              Font Geist (giấy phép OFL)
docs/screenshots/   Ảnh dùng trong README
```

## Dùng lại cho dự án khác

- Đổi màu: `css/theme.css` và các biến CSS trong `css/styles.css`.
- Thêm / bớt menu: biến `groups` trong `js/script.js`.
- Thay dữ liệu mẫu: hàm `seed()` trong `js/store.js`.
