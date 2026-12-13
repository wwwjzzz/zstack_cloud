variable "zstack_host" {
  type        = string
  description = "Адрес узла управления ZStack без схемы и без учётных данных в URL."
}

variable "zstack_port" {
  type        = number
  description = "Порт API узла управления."
  default     = 8080
}

variable "service_kind" {
  type        = string
  description = "Услуга портала: vm, vm-disk, database, ceph или namespace."
  default     = "vm"

  validation {
    condition     = contains(["vm", "vm-disk", "database", "ceph", "namespace"], var.service_kind)
    error_message = "Услуга принимает vm, vm-disk, database, ceph или namespace."
  }
}

variable "name" {
  type        = string
  description = "Имя виртуальной машины, как на форме портала."

  validation {
    condition     = length(var.name) >= 1 && length(var.name) <= 255
    error_message = "Имя сервера должно быть от 1 до 255 символов."
  }
}

variable "description" {
  type        = string
  description = "Описание услуги. Пустая строка допустима."
  default     = ""
}

variable "image_uuid" {
  type        = string
  description = "UUID образа, выбранного в каталоге портала. Нужен для виртуальной машины."
  default     = ""

  validation {
    condition     = !contains(["vm", "vm-disk"], var.service_kind) || length(var.image_uuid) > 0
    error_message = "Для виртуальной машины укажите образ."
  }
}

variable "l3_network_uuid" {
  type        = string
  description = "UUID сети L3, выбранной в каталоге портала. Нужен для виртуальной машины."
  default     = ""

  validation {
    condition     = !contains(["vm", "vm-disk"], var.service_kind) || length(var.l3_network_uuid) > 0
    error_message = "Для виртуальной машины укажите сеть L3."
  }
}

variable "cpu" {
  type        = number
  description = "Число vCPU. Квоту проверяет портал до передачи этого значения."
  default     = 0

  validation {
    condition     = !contains(["vm", "vm-disk"], var.service_kind) || (var.cpu >= 1 && var.cpu == floor(var.cpu))
    error_message = "CPU должен быть целым числом от 1."
  }
}

variable "memory_gib" {
  type        = number
  description = "Память в ГиБ. Ресурс zstack_instance принимает memory_size в мегабайтах."
  default     = 0

  validation {
    condition     = !contains(["vm", "vm-disk"], var.service_kind) || (var.memory_gib >= 1 && var.memory_gib == floor(var.memory_gib))
    error_message = "Память должна быть целым числом ГиБ от 1."
  }
}

variable "disk_gib" {
  type        = number
  description = "Размер корневого диска в ГиБ. В провайдере root_disk.size задаётся в гигабайтах."
  default     = 0

  validation {
    condition     = !contains(["vm", "vm-disk"], var.service_kind) || (var.disk_gib >= 1 && var.disk_gib == floor(var.disk_gib))
    error_message = "Корневой диск должен быть целым числом ГиБ от 1."
  }
}

variable "data_disk_gib" {
  type        = number
  description = "Размер диска данных в ГиБ. Ноль означает услугу без диска данных."
  default     = 0

  validation {
    condition     = var.data_disk_gib >= 0 && var.data_disk_gib == floor(var.data_disk_gib) && (var.service_kind != "vm-disk" || var.data_disk_gib >= 1)
    error_message = "Диск данных должен быть целым числом ГиБ от 1 для услуги с диском данных."
  }
}

variable "ceph_gib" {
  type        = number
  description = "Размер отдельного тома Ceph в ГиБ. Ноль означает, что том не описывается."
  default     = 0

  validation {
    condition     = var.ceph_gib >= 0 && var.ceph_gib == floor(var.ceph_gib) && (var.service_kind != "ceph" || var.ceph_gib >= 1)
    error_message = "Том Ceph должен быть целым числом ГиБ от 1."
  }
}

variable "ceph_pool_uuid" {
  type        = string
  description = "UUID пула Ceph. Обязателен, если ceph_gib больше нуля."
  default     = ""

  validation {
    condition     = var.ceph_gib == 0 || length(var.ceph_pool_uuid) > 0
    error_message = "Для тома Ceph укажите UUID пула."
  }
}

variable "ceph_pool_name" {
  type        = string
  description = "Имя пула Ceph. Попадает в описание тома, как в портале."
  default     = ""
}

variable "database_gib" {
  type        = number
  description = "Размер базы в Ceph, ГиБ. Ноль означает, что база не описывается."
  default     = 0

  validation {
    condition     = var.database_gib >= 0 && var.database_gib == floor(var.database_gib) && (var.service_kind != "database" || var.database_gib >= 1)
    error_message = "База должна занимать целое число ГиБ от 1."
  }
}

variable "database_engine" {
  type        = string
  description = "Движок базы: postgresql или clickhouse. Пусто, если базы нет."
  default     = ""

  validation {
    condition     = var.database_gib == 0 || contains(["postgresql", "clickhouse"], var.database_engine)
    error_message = "Движок базы — postgresql или clickhouse."
  }
}

variable "database_cluster_name" {
  type        = string
  description = "Имя уже созданного кластера базы. Портал кластер не создаёт."
  default     = ""

  validation {
    condition     = var.database_gib == 0 || length(var.database_cluster_name) > 0
    error_message = "Для базы укажите имя кластера."
  }
}

variable "database_pool_uuid" {
  type        = string
  description = "UUID пула Ceph для базы."
  default     = ""

  validation {
    condition     = var.database_gib == 0 || length(var.database_pool_uuid) > 0
    error_message = "Для базы укажите UUID пула Ceph."
  }
}

variable "namespace_name" {
  type        = string
  description = "Имя namespace. Пустая строка означает, что namespace не описывается."
  default     = ""

  validation {
    condition = (
      var.service_kind != "namespace" && var.namespace_name == ""
      ) || can(regex("^[a-z0-9]([-a-z0-9]*[a-z0-9])?$", var.namespace_name))
    error_message = "Имя namespace: латиница в нижнем регистре, цифры и дефис, без дефиса по краям."
  }

  validation {
    condition     = length(var.namespace_name) <= 63
    error_message = "Имя namespace не длиннее 63 символов."
  }
}

variable "namespace_cluster_name" {
  type        = string
  description = "Имя уже созданного кластера Kubernetes. Портал кластер не создаёт."
  default     = ""

  validation {
    condition     = var.namespace_name == "" || length(var.namespace_cluster_name) > 0
    error_message = "Для namespace укажите имя кластера."
  }
}

variable "namespace_cpu" {
  type        = number
  description = "vCPU, которые резервирует namespace."
  default     = 0

  validation {
    condition     = var.namespace_name == "" || (var.namespace_cpu >= 1 && var.namespace_cpu == floor(var.namespace_cpu))
    error_message = "CPU namespace должен быть целым числом от 1."
  }
}

variable "namespace_memory_gib" {
  type        = number
  description = "Память namespace в ГиБ."
  default     = 0

  validation {
    condition     = var.namespace_name == "" || (var.namespace_memory_gib >= 1 && var.namespace_memory_gib == floor(var.namespace_memory_gib))
    error_message = "Память namespace должна быть целым числом ГиБ от 1."
  }
}

variable "power_state" {
  type        = string
  description = "Желаемое питание: Running запускает машину, Stopped останавливает."
  default     = "Running"

  validation {
    condition     = contains(["Running", "Stopped"], var.power_state)
    error_message = "Питание принимает только Running или Stopped."
  }
}
