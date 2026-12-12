variable "zstack_host" {
  type        = string
  description = "Адрес узла управления ZStack без схемы и без учётных данных в URL."
}

variable "zstack_port" {
  type        = number
  description = "Порт API узла управления."
  default     = 8080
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
  description = "UUID образа, выбранного в каталоге портала."
}

variable "l3_network_uuid" {
  type        = string
  description = "UUID сети L3, выбранной в каталоге портала."
}

variable "cpu" {
  type        = number
  description = "Число vCPU. Квоту проверяет портал до передачи этого значения."

  validation {
    condition     = var.cpu >= 1 && var.cpu == floor(var.cpu)
    error_message = "CPU должен быть целым числом от 1."
  }
}

variable "memory_gib" {
  type        = number
  description = "Память в ГиБ. Ресурс zstack_instance принимает memory_size в мегабайтах."

  validation {
    condition     = var.memory_gib >= 1 && var.memory_gib == floor(var.memory_gib)
    error_message = "Память должна быть целым числом ГиБ от 1."
  }
}

variable "disk_gib" {
  type        = number
  description = "Размер корневого диска в ГиБ. В провайдере root_disk.size задаётся в гигабайтах."

  validation {
    condition     = var.disk_gib >= 1 && var.disk_gib == floor(var.disk_gib)
    error_message = "Корневой диск должен быть целым числом ГиБ от 1."
  }
}

variable "data_disk_gib" {
  type        = number
  description = "Размер диска данных в ГиБ. Ноль означает услугу без диска данных."
  default     = 0

  validation {
    condition     = var.data_disk_gib >= 0 && var.data_disk_gib == floor(var.data_disk_gib)
    error_message = "Диск данных должен быть целым числом ГиБ от 0."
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
