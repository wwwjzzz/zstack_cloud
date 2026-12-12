# Backend

Backend описывает создание виртуальной машины модулем Terraform. Это не сервис, который по кнопке заказа запускает `terraform apply`. Исполнителя в этом шаге нет: каталог фиксирует, какой ресурс облака соответствует услуге портала.

Рабочий клиент `lib/zstack.ts` остаётся в корне и по-прежнему вызывает `POST /zstack/v1/vm-instances`. Модуль его не заменяет.

## Провайдер

Реестр Terraform: [ZStack-Robot/zstack](https://registry.terraform.io/providers/ZStack-Robot/zstack/latest/docs). Источник в конфигурации — `ZStack-Robot/zstack`, не путь Context7 и не вымышленный `zstackio/zstack`.

Ресурс машины в этом провайдере называется `zstack_instance`. Питание описывает отдельный ресурс `zstack_instance_state`. Схема сверена со страницами ресурса в реестре: память у `memory_size` задаётся в мегабайтах, размер `root_disk.size` и `data_disks.size` — в гигабайтах.

Частное облако по-прежнему говорит по REST `/zstack/v1` с заголовком `Authorization: OAuth {sessionUuid}`. Индекс Context7 `/zstackio/zstack` с путём `/zstack/api/v1` для этого облака не используется. Провайдер сам ходит в API узла. Модуль путь REST не дублирует.

Вход провайдера — адрес и порт узла управления. Ключ доступа задаётся только окружением: `ZSTACK_ACCESS_KEY_ID` и `ZSTACK_ACCESS_KEY_SECRET`. Пароль учётной записи, сессия браузера и `.env.local` в файлы Terraform не записываются. Учётная запись `admin` с паролем в провайдере возможна, но для портала не описывается: ключ доступа не равен паролю пользователя сайта.

## Модуль услуги

Каталог `backend/terraform` описывает одну услугу «виртуальная машина».

Вход модуля совпадает с заказом frontend:

| Заказ портала | Переменная модуля | Куда попадает |
| --- | --- | --- |
| `name` | `name` | `zstack_instance.name` |
| `description` | `description` | `zstack_instance.description` |
| `imageUuid` | `image_uuid` | `zstack_instance.image_uuid` |
| `l3NetworkUuid` | `l3_network_uuid` | `network_interfaces` |
| `cpuNum` | `cpu` | `cpu_num` |
| `memoryGiB` | `memory_gib` | `memory_size` = ГиБ × 1024 |
| `diskGiB` | `disk_gib` | `root_disk.size` |
| `dataDiskGiB` | `data_disk_gib` | `data_disks`, если число больше нуля |

Ноль в `data_disk_gib` означает услугу без диска данных. Предложение экземпляра не задаётся: CPU и память передаются числами, как на форме портала.

Стратегия создания — `InstantStart`, как у текущего клиента. Питание после создания держит `zstack_instance_state`: `Running` или `Stopped`, остановка со `stop_type` `grace`.

## Квоты

Модуль квоты не читает и не отклоняет заказ. Перед тем как числа станут переменными модуля, портал проверяет остаток по `vm.cpuNum`, `vm.memorySize` и `volume.capacity`. Диск данных входит в ту же дисковую квоту, что и корневой диск. Сообщение об отказе остаётся на русском и называет ресурс.

## Запуск, остановка, удаление

Операции описаны ресурсами, без раннера.

- Запуск — `zstack_instance_state.state = "Running"`.
- Остановка — `state = "Stopped"`. Ресурс состояния только меняет питание. Удаление этого ресурса из конфигурации машину не удаляет и не останавливает.
- Удаление услуги — удаление ресурса `zstack_instance`. `expunge` выключен: модуль не описывает немедленное стирание в обход обычного удаления.

## Чего в каталоге нет

Нет файла состояния, нет `terraform apply` и нет значений ключа. Пример входа — `terraform.tfvars.example`. Проверка модуля, когда она понадобится, — `terraform validate` в `backend/terraform` без применения.
